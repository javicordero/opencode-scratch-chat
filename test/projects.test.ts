import assert from "node:assert/strict"
import { test } from "node:test"
import { createProjects } from "../src/flows/projects.ts"
import { fail, ok, type Result } from "../src/shared/result.ts"
import { createPathRules, joinPath, parentPath } from "../src/shared/paths.ts"
import type {
  ClientPorts,
  DraftPort,
  ScratchFsPort,
  SessionClientPort,
  SessionsPort,
  Settings,
} from "../src/shared/types.ts"

// In-memory doubles for fs, settings, draft, sessions and the session client.

// Fixtures use the host's own path model: the flows validate every location with
// validateDirectory, which only accepts absolute paths of the machine running the tests.
const PLATFORM: "win32" | "darwin" | "linux" =
  process.platform === "win32" ? "win32" : process.platform === "darwin" ? "darwin" : "linux"
const BASE = PLATFORM === "win32" ? "C:\\Users\\someone\\AppData\\Local" : "/home/me/.local/share"
const DEFAULT_PARENT = joinPath(BASE, "Scratch-Chat-Projects")

interface FsState {
  base: string
  existing: Set<string>
  // Paths that exist but are files, so isDirectory answers false.
  files: Set<string>
  deny: Set<string>
  // Paths whose fs call rejects, as an unloaded Ipc or a Node error would.
  throwing: Set<string>
  mkdirs: string[]
  // What gitInit does: succeed, resolve false, or reject with gitMessage.
  gitOutcome: "ok" | "false" | "throw"
  gitMessage: string
  // Every directory gitInit was called with, in order.
  gitCalls: string[]
}

function makeFs(init: Partial<FsState> = {}): { fs: ScratchFsPort; state: FsState } {
  const state: FsState = {
    base: BASE,
    existing: new Set<string>(),
    files: new Set<string>(),
    deny: new Set<string>(),
    throwing: new Set<string>(),
    mkdirs: [],
    gitOutcome: "ok",
    gitMessage: "fatal: could not create work tree",
    gitCalls: [],
    ...init,
  }
  const fs: ScratchFsPort = {
    localAppData: async (): Promise<string> => state.base,
    exists: async (path: string): Promise<boolean> => {
      if (state.throwing.has(path)) throw new Error('Ipc "local.fs" is unavailable: failed')
      return state.existing.has(path)
    },
    isDirectory: async (path: string): Promise<boolean> => {
      if (state.throwing.has(path)) throw new Error('Ipc "local.fs" is unavailable: failed')
      return state.existing.has(path) && !state.files.has(path)
    },
    isEmpty: async (path: string): Promise<boolean> =>
      state.existing.has(path) && !state.files.has(path),
    mkdirs: async (path: string): Promise<boolean> => {
      state.mkdirs.push(path)
      if (state.deny.has(path)) return false
      state.existing.add(path)
      return true
    },
    copyTree: async (): Promise<boolean> => true,
    removeTree: async (): Promise<boolean> => true,
    gitInit: async (path: string): Promise<boolean> => {
      state.gitCalls.push(path)
      if (state.gitOutcome === "throw") throw new Error(state.gitMessage)
      return state.gitOutcome === "ok"
    },
  }
  return { fs, state }
}

interface ClientCalls {
  vcsInit: string[]
}

function makeClients(
  vcs: (directory: string) => Promise<Result<"initialized" | "already">>,
): { clients: ClientPorts; calls: ClientCalls } {
  const calls: ClientCalls = { vcsInit: [] }
  const client: SessionClientPort = {
    locationGet: async () => fail("not.used"),
    vcsInit: async (directory: string) => {
      calls.vcsInit.push(directory)
      return vcs(directory)
    },
    sessionGet: async () => fail("not.used"),
    sessionMove: async () => fail("not.used"),
    projectList: async () => ok<readonly { id: string; canonical: string; name: string }[]>([]),
    projectUpdate: async () => ok<null>(null),
  }
  const clients: ClientPorts = { clientFor: () => client }
  return { clients, calls }
}

interface DraftState {
  opened: { server: string; directory: string; prompt: string }[]
}

function makeDraft(): { port: DraftPort; state: DraftState } {
  const state: DraftState = { opened: [] }
  const port: DraftPort = {
    open: (input): void => {
      state.opened.push({ ...input })
    },
  }
  return { port, state }
}

function makeSessions(primary: string | undefined): SessionsPort {
  return {
    current: () => undefined,
    list: () => [],
    primaryServerId: () => primary,
  }
}

// `initGit` may or may not be part of Settings yet (another worker adds it), so the object is
// asserted: the flow reads it structurally and treats anything but false as the default.
function settingsPort(location: string | null, initGit?: boolean, root: string | null = null) {
  const values = { root, location, initGit }
  return {
    settings: () => values as Settings,
    update: (): void => {},
  }
}

function expectCode(result: Result<unknown>, expected: string): void {
  assert.ok(result, "no Result returned")
  assert.strictEqual(result.ok, false, "expected a failure, got " + JSON.stringify(result))
  assert.strictEqual((result as { code: string }).code, expected)
}

function make(overrides: {
  fsState?: Partial<FsState>
  location?: string | null
  root?: string | null
  initGit?: boolean
  primary?: string | undefined
  vcs?: (directory: string) => Promise<Result<"initialized" | "already">>
} = {}) {
  const { fs, state } = makeFs(overrides.fsState)
  const draft = makeDraft()
  const primary: string | undefined = "primary" in overrides ? overrides.primary : "srv-1"
  const { clients, calls } = makeClients(
    overrides.vcs ?? (async () => ok<"initialized" | "already">("initialized")),
  )
  const projects = createProjects({
    fs,
    settings: settingsPort(
      overrides.location === undefined ? null : overrides.location,
      overrides.initGit,
      overrides.root === undefined ? null : overrides.root,
    ),
    draft: draft.port,
    sessions: makeSessions(primary),
    clients,
  })
  return { projects, fsState: state, draft: draft.state, calls }
}

test("defaultLocation: the saved choice wins, else a default under localAppData", async () => {
  const saved = joinPath(BASE, "Elsewhere Projects")
  const withSaved = make({ location: saved })
  assert.strictEqual(await withSaved.projects.defaultLocation(), saved)
  assert.strictEqual(await make().projects.defaultLocation(), DEFAULT_PARENT)
  const noBase = make({ fsState: { base: "" } })
  assert.strictEqual(await noBase.projects.defaultLocation(), null)
})

test("defaultLocation: a saved choice outside the root wins over the root", async () => {
  const root = joinPath(BASE, "Downloads")
  const saved = joinPath(BASE, "Elsewhere Projects")
  const withRoot = make({ root, location: saved, fsState: { existing: new Set([root]) } })
  assert.strictEqual(await withRoot.projects.defaultLocation(), saved)
})

test("defaultLocation: never the root or a folder inside it", async () => {
  const root = joinPath(BASE, "Downloads")
  const state = { existing: new Set([root]) }

  // No saved choice: the root's parent is proposed, never the root itself.
  const noSaved = make({ root, fsState: state })
  assert.strictEqual(await noSaved.projects.defaultLocation(), parentPath(root))

  // A saved choice at or inside the root is replaced by the same parent.
  const atRoot = make({ root, location: root, fsState: state })
  assert.strictEqual(await atRoot.projects.defaultLocation(), parentPath(root))
  const inside = make({ root, location: joinPath(root, "chat"), fsState: state })
  assert.strictEqual(await inside.projects.defaultLocation(), parentPath(root))
})

test("defaultLocation: case folding follows the host (win32/darwin fold, linux does not)", async () => {
  const folds: boolean = createPathRules(PLATFORM).sameSegment("A", "a")
  const root = joinPath(BASE, "Downloads")
  const saved = joinPath(joinPath(BASE, "downloads"), "Projects")
  const { projects } = make({ root, location: saved, fsState: { existing: new Set([root]) } })

  // On a folding host the saved choice reads as inside the root, so the root's parent wins.
  assert.strictEqual(await projects.defaultLocation(), folds ? parentPath(root) : saved)
})

test("defaultLocation: a missing, unreadable, file or invalid root falls back", async () => {
  const root = joinPath(BASE, "Downloads")
  const saved = joinPath(BASE, "Elsewhere Projects")

  // Missing from the disk: the saved choice (then the default) still answers.
  assert.strictEqual(await make({ root, location: saved }).projects.defaultLocation(), saved)
  // Present but a file, not a folder.
  const asFile = make({
    root,
    fsState: { existing: new Set([root]), files: new Set([root]) },
  })
  assert.strictEqual(await asFile.projects.defaultLocation(), DEFAULT_PARENT)
  // The fs call rejects (an unloaded Ipc): the fallback is kept, nothing throws.
  const unreadable = make({ root, fsState: { throwing: new Set([root]) } })
  assert.strictEqual(await unreadable.projects.defaultLocation(), DEFAULT_PARENT)
  // Not an absolute path: the shared validator rejects it before the disk.
  assert.strictEqual(await make({ root: "Downloads" }).projects.defaultLocation(), DEFAULT_PARENT)
})

test("checkTarget: creates the built-in default parent and reports a free folder", async () => {
  const { projects, fsState } = make()

  const target = await projects.checkTarget({ name: "demo", location: DEFAULT_PARENT })
  assert.ok(target.ok, "expected ok, got " + JSON.stringify(target))
  if (!target.ok) return
  assert.strictEqual(target.value.directory, joinPath(DEFAULT_PARENT, "demo"))
  assert.strictEqual(target.value.exists, false)
  assert.ok(fsState.existing.has(DEFAULT_PARENT), "the default parent was not created")
  assert.deepStrictEqual(fsState.mkdirs, [DEFAULT_PARENT], "only the parent should be made")
})

test("checkTarget: an existing project folder is reported, not rejected", async () => {
  const later = joinPath(DEFAULT_PARENT, "demo")
  const { projects } = make({ fsState: { existing: new Set([DEFAULT_PARENT, later]) } })
  const target = await projects.checkTarget({ name: "demo", location: DEFAULT_PARENT })
  assert.ok(target.ok, "expected ok, got " + JSON.stringify(target))
  if (!target.ok) return
  assert.strictEqual(target.value.exists, true)
})

test("checkTarget: a denied default parent is path.notWritable", async () => {
  const { projects, fsState } = make({ fsState: { deny: new Set([DEFAULT_PARENT]) } })
  expectCode(await projects.checkTarget({ name: "demo", location: DEFAULT_PARENT }), "path.notWritable")
  assert.strictEqual(fsState.existing.has(DEFAULT_PARENT), false)
})

test("checkTarget: never creates a location the user picked", async () => {
  const chosen = joinPath(BASE, "Elsewhere Projects")
  const saved = make({ location: chosen })
  expectCode(await saved.projects.checkTarget({ name: "demo", location: chosen }), "path.notWritable")
  assert.strictEqual(saved.fsState.existing.has(chosen), false)

  const typed = joinPath(BASE, "Typed Projects")
  const started = make()
  expectCode(await started.projects.checkTarget({ name: "demo", location: typed }), "path.notWritable")
  assert.strictEqual(started.fsState.existing.has(typed), false)
  assert.deepStrictEqual(started.fsState.mkdirs, [], "mkdirs was called for a user location")
})

test("create: makes the folder, initializes git and opens the draft with an empty prompt", async () => {
  const { projects, fsState, draft, calls } = make()
  const directory = joinPath(DEFAULT_PARENT, "demo")

  const made = await projects.create({ name: "demo", location: DEFAULT_PARENT })
  assert.ok(made.ok, "expected ok, got " + JSON.stringify(made))
  if (!made.ok) return
  assert.strictEqual(made.value.directory, directory)
  assert.strictEqual(made.value.git, true)
  assert.strictEqual(made.value.warning, undefined)
  assert.ok(fsState.existing.has(directory), "the project folder was not created")
  assert.deepStrictEqual(fsState.gitCalls, [directory], "local git runs in the new folder")
  assert.deepStrictEqual(calls.vcsInit, [], "the server is not asked when local git worked")
  assert.deepStrictEqual(draft.opened, [{ server: "srv-1", directory, prompt: "" }])
})

test("create: a double git failure is non-blocking and carries the real local reason", async () => {
  const message = "Git is not installed or not on PATH (git init in " + joinPath(DEFAULT_PARENT, "demo") + ")"
  const { projects, fsState, draft } = make({
    fsState: { gitOutcome: "throw", gitMessage: message },
    vcs: async () => fail("git.missing", "git not found"),
  })
  const directory = joinPath(DEFAULT_PARENT, "demo")

  const made = await projects.create({ name: "demo", location: DEFAULT_PARENT })
  assert.ok(made.ok, "expected ok, got " + JSON.stringify(made))
  if (!made.ok) return
  assert.strictEqual(made.value.git, false)
  assert.strictEqual(made.value.warning, "git.failed")
  assert.strictEqual(made.value.warningDetail, message)
  assert.ok(fsState.existing.has(directory), "the folder was rolled back")
  assert.deepStrictEqual(draft.opened, [{ server: "srv-1", directory, prompt: "" }])
})

test("create: the server vcs init succeeds after a local failure (already a repo is success)", async () => {
  const { projects, fsState, draft, calls } = make({
    fsState: { gitOutcome: "false" },
    vcs: async () => ok<"initialized" | "already">("already"),
  })
  const directory = joinPath(DEFAULT_PARENT, "demo")

  const made = await projects.create({ name: "demo", location: DEFAULT_PARENT })
  assert.ok(made.ok, "expected ok, got " + JSON.stringify(made))
  if (!made.ok) return
  assert.strictEqual(made.value.git, true)
  assert.strictEqual(made.value.warning, undefined)
  assert.deepStrictEqual(fsState.gitCalls, [directory])
  assert.deepStrictEqual(calls.vcsInit, [directory])
  assert.strictEqual(draft.opened.length, 1)
})

test("create: a server failure after a local false uses the server code as detail", async () => {
  const { projects, draft } = make({
    fsState: { gitOutcome: "false" },
    vcs: async () => fail("vcs.conflict"),
  })
  const made = await projects.create({ name: "demo", location: DEFAULT_PARENT })
  assert.ok(made.ok, "expected ok, got " + JSON.stringify(made))
  if (!made.ok) return
  assert.strictEqual(made.value.git, false)
  assert.strictEqual(made.value.warning, "git.failed")
  assert.strictEqual(made.value.warningDetail, "vcs.conflict")
  assert.strictEqual(draft.opened.length, 1)
})

test("create: initGit=false skips local git and the server vcs, with no warning", async () => {
  const { projects, fsState, draft, calls } = make({ initGit: false })
  const directory = joinPath(DEFAULT_PARENT, "demo")

  const made = await projects.create({ name: "demo", location: DEFAULT_PARENT })
  assert.ok(made.ok, "expected ok, got " + JSON.stringify(made))
  if (!made.ok) return
  assert.strictEqual(made.value.git, false)
  assert.strictEqual(made.value.warning, undefined)
  assert.deepStrictEqual(fsState.gitCalls, [])
  assert.deepStrictEqual(calls.vcsInit, [])
  assert.ok(fsState.existing.has(directory), "the folder was not created")
  assert.deepStrictEqual(draft.opened, [{ server: "srv-1", directory, prompt: "" }])
})

test("create: an existing folder is name.exists and is not touched", async () => {
  const directory = joinPath(DEFAULT_PARENT, "demo")
  const { projects, fsState, calls } = make({
    fsState: { existing: new Set([DEFAULT_PARENT, directory]) },
  })
  expectCode(await projects.create({ name: "demo", location: DEFAULT_PARENT }), "name.exists")
  assert.strictEqual(fsState.mkdirs.includes(directory), false)
  assert.deepStrictEqual(fsState.gitCalls, [])
  assert.deepStrictEqual(calls.vcsInit, [])
})

test("checkTarget: invalid names and relative locations keep their codes", async () => {
  const { projects, fsState } = make()
  expectCode(await projects.checkTarget({ name: "", location: DEFAULT_PARENT }), "name.empty")
  expectCode(await projects.checkTarget({ name: "CON", location: DEFAULT_PARENT }), "name.reservedWord")
  expectCode(await projects.checkTarget({ name: "demo", location: "" }), "path.notAbsolute")
  assert.deepStrictEqual(fsState.mkdirs, [], "validation failures touched the disk")
})

test("create: without a primary server nothing is created", async () => {
  const { projects, fsState, draft } = make({
    primary: undefined,
    fsState: { existing: new Set([DEFAULT_PARENT]) },
  })
  expectCode(await projects.create({ name: "demo", location: DEFAULT_PARENT }), "server.unavailable")
  assert.deepStrictEqual(fsState.mkdirs, [])
  assert.deepStrictEqual(fsState.gitCalls, [])
  assert.deepStrictEqual(draft.opened, [])
})

// The exact dialog case: name "asfa", location the user's Desktop.
const DESKTOP = joinPath(PLATFORM === "win32" ? "C:\\Users\\someone" : "/home/me", "Desktop")

test("checkTarget/create: asfa under the Desktop makes Desktop\\asfa", async () => {
  const directory = joinPath(DESKTOP, "asfa")
  const { projects, fsState, draft } = make({ fsState: { existing: new Set([DESKTOP]) } })

  const target = await projects.checkTarget({ name: "asfa", location: DESKTOP })
  assert.ok(target.ok, "expected ok, got " + JSON.stringify(target))
  if (!target.ok) return
  assert.strictEqual(target.value.directory, directory)
  assert.strictEqual(target.value.exists, false)

  const made = await projects.create({ name: "asfa", location: DESKTOP })
  assert.ok(made.ok, "expected ok, got " + JSON.stringify(made))
  if (!made.ok) return
  assert.strictEqual(made.value.directory, directory)
  assert.strictEqual(made.value.git, true)
  assert.ok(fsState.existing.has(directory), "the project folder was not created")
  assert.deepStrictEqual(fsState.gitCalls, [directory])
  assert.deepStrictEqual(draft.opened, [{ server: "srv-1", directory, prompt: "" }])
})

test("create: an asfa folder already on the Desktop is name.exists", async () => {
  const directory = joinPath(DESKTOP, "asfa")
  const { projects, fsState, calls } = make({
    fsState: { existing: new Set([DESKTOP, directory]) },
  })

  const target = await projects.checkTarget({ name: "asfa", location: DESKTOP })
  assert.ok(target.ok)
  if (!target.ok) return
  assert.strictEqual(target.value.exists, true)

  expectCode(await projects.create({ name: "asfa", location: DESKTOP }), "name.exists")
  assert.strictEqual(fsState.mkdirs.includes(directory), false)
  assert.deepStrictEqual(fsState.gitCalls, [])
  assert.deepStrictEqual(calls.vcsInit, [])
})

test("create: a name with spaces becomes one folder", async () => {
  const directory = joinPath(DEFAULT_PARENT, "my project")
  const { projects, fsState } = make({ fsState: { existing: new Set([DEFAULT_PARENT]) } })

  const made = await projects.create({ name: "my project", location: DEFAULT_PARENT })
  assert.ok(made.ok, "expected ok, got " + JSON.stringify(made))
  if (!made.ok) return
  assert.strictEqual(made.value.directory, directory)
  assert.ok(fsState.existing.has(directory))
})

test("create: a folder that cannot be written is path.notWritable", async () => {
  const directory = joinPath(DESKTOP, "asfa")
  const { projects, fsState } = make({
    fsState: { existing: new Set([DESKTOP]), deny: new Set([directory]) },
  })

  expectCode(await projects.create({ name: "asfa", location: DESKTOP }), "path.notWritable")
  assert.strictEqual(fsState.existing.has(directory), false)
})

test("checkTarget: an unavailable fs Ipc rejects; the dialog owns the message", async () => {
  // The flow does not swallow a dead bridge: src/ui/dialogs.tsx maps the rejection to copy.
  const { projects } = make({ fsState: { throwing: new Set([DESKTOP]) } })
  await assert.rejects(
    projects.checkTarget({ name: "asfa", location: DESKTOP }),
    /Ipc "local\.fs" is unavailable/,
  )
})
