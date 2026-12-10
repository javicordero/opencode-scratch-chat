import assert from "node:assert/strict"
import { test } from "node:test"
import { createWorkspaces } from "../src/flows/workspaces.ts"
import { joinPath, parentPath, workspaceName } from "../src/shared/paths.ts"
import { fail, ok, type Result } from "../src/shared/result.ts"
import type {
  ClientPorts,
  DraftPort,
  ScratchFsPort,
  SessionClientPort,
  SessionsPort,
  SessionView,
  Settings,
  SettingsPort,
} from "../src/shared/types.ts"

// In-memory doubles for the four ports: no framework, no disk.

// Fixtures use the host's own path model: adopt validates its location with
// validateDirectory, which only accepts absolute paths of the machine running the tests.
const PLATFORM: "win32" | "darwin" | "linux" =
  process.platform === "win32" ? "win32" : process.platform === "darwin" ? "darwin" : "linux"
const BASE = PLATFORM === "win32" ? "C:\\Users\\someone\\AppData\\Local" : "/home/me/.local/share"
const OTHER = PLATFORM === "win32" ? "C:\\Other" : "/Other"
const OUTSIDE = joinPath(OTHER, "chat")
const STAMP = Date.UTC(2026, 11, 8, 10, 0, 0)

interface FsState {
  base: string
  existing: Set<string>
  dirs: Set<string>
  // Directories that exist but hold entries, so isEmpty answers false.
  nonEmpty: Set<string>
  deny: Set<string>
  mkdirs: string[]
  gitInits: string[]
  removed: string[]
  gitInitOk: boolean
  // When set, mkdirs waits on it so a test can hold a root check in flight.
  gate: Promise<void> | null
}

function makeFs(init: Partial<FsState> = {}): { fs: ScratchFsPort; state: FsState } {
  const state: FsState = {
    base: BASE,
    existing: new Set<string>(),
    dirs: new Set<string>(),
    nonEmpty: new Set<string>(),
    deny: new Set<string>(),
    mkdirs: [],
    gitInits: [],
    removed: [],
    gitInitOk: true,
    gate: null,
    ...init,
  }
  const fs: ScratchFsPort = {
    localAppData: async (): Promise<string> => state.base,
    exists: async (path: string): Promise<boolean> => state.existing.has(path),
    isDirectory: async (path: string): Promise<boolean> => state.dirs.has(path),
    mkdirs: async (path: string): Promise<boolean> => {
      state.mkdirs.push(path)
      if (state.gate) await state.gate
      if (state.deny.has(path)) return false
      state.existing.add(path)
      state.dirs.add(path)
      return true
    },
    isEmpty: async (path: string): Promise<boolean> =>
      state.existing.has(path) && state.dirs.has(path) && !state.nonEmpty.has(path),
    copyTree: async (): Promise<boolean> => true,
    removeTree: async (path: string): Promise<boolean> => {
      state.removed.push(path)
      state.existing.delete(path)
      return true
    },
    gitInit: async (path: string): Promise<boolean> => {
      state.gitInits.push(path)
      if (!state.gitInitOk) return false
      state.existing.add(joinPath(path, ".git"))
      state.nonEmpty.add(path)
      return true
    },
  }
  return { fs, state }
}

function makeSettings(root: string | null): { port: SettingsPort; state: Settings; updates: Partial<Settings>[] } {
  const state: Settings = { root, location: null, initGit: true }
  const updates: Partial<Settings>[] = []
  const port: SettingsPort = {
    settings: (): Settings => state,
    update: (patch: Partial<Settings>): void => {
      updates.push(patch)
      Object.assign(state, patch)
    },
  }
  return { port, state, updates }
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

function makeSessions(rows: SessionView[], primary: string | undefined): SessionsPort {
  return {
    current: (): SessionView | undefined => rows[0],
    list: (): readonly SessionView[] => rows,
    primaryServerId: (): string | undefined => primary,
  }
}

function session(overrides: Partial<SessionView> = {}): SessionView {
  return { id: "s1", directory: "", title: "Chat", server: "srv-1", busy: false, ...overrides }
}

// Client double: the move is recorded, and the follow-up get reports what the server would say.
interface SdkState {
  moveCode: string | null
  getFails: boolean
  getBusy: boolean
  reported: string | null
  moved: { id: string; directory: string }[]
  gets: string[]
}

function makeClients(init: Partial<SdkState> = {}): { clients: ClientPorts; state: SdkState } {
  const state: SdkState = {
    moveCode: null,
    getFails: false,
    getBusy: false,
    reported: null,
    moved: [],
    gets: [],
    ...init,
  }
  const client: SessionClientPort = {
    locationGet: async (): Promise<Result<{ project: string; canonical: string }>> =>
      ok({ project: "", canonical: "" }),
    vcsInit: async (): Promise<Result<"initialized" | "already">> => ok("already"),
    sessionGet: async (sessionId: string): Promise<Result<{ directory: string; busy: boolean }>> => {
      state.gets.push(sessionId)
      if (state.getFails) return fail("session.failed", "gone")
      if (state.getBusy) return ok({ directory: "", busy: true })
      const last = state.moved[state.moved.length - 1]
      const directory: string = state.reported ?? (last ? last.directory : "")
      return ok({ directory, busy: false })
    },
    sessionMove: async (sessionId: string, directory: string): Promise<Result<null>> => {
      if (state.moveCode) return fail(state.moveCode, directory)
      state.moved.push({ id: sessionId, directory })
      return ok(null)
    },
    projectList: async (): Promise<Result<readonly { id: string; canonical: string; name: string }[]>> =>
      ok([]),
    projectUpdate: async (): Promise<Result<null>> => ok(null),
  }
  return { clients: { clientFor: (): SessionClientPort => client }, state }
}

function expectCode(result: Result<unknown>, expected: string): void {
  assert.ok(result, "no Result returned")
  assert.strictEqual(result.ok, false, "expected a failure, got " + JSON.stringify(result))
  assert.strictEqual((result as { code: string }).code, expected)
}

function make(overrides: {
  fsState?: Partial<FsState>
  root?: string | null
  rows?: SessionView[]
  primary?: string | undefined
  sdk?: Partial<SdkState>
} = {}) {
  const { fs, state } = makeFs(overrides.fsState)
  const settings = makeSettings(overrides.root === undefined ? null : overrides.root)
  const draft = makeDraft()
  const primary: string | undefined = "primary" in overrides ? overrides.primary : "srv-1"
  const sessions = makeSessions(overrides.rows ?? [], primary)
  const clients = makeClients(overrides.sdk)
  const workspaces = createWorkspaces({
    fs,
    settings: settings.port,
    draft: draft.port,
    sessions,
    clients: clients.clients,
    now: () => STAMP,
  })
  return {
    workspaces,
    fsState: state,
    settings,
    draft: draft.state,
    sdkState: clients.state,
  }
}

test("ensureRoot: default root under localAppData, persisted, created and git-initialized", async () => {
  const { workspaces, fsState, settings } = make()
  const root = joinPath(BASE, "Scratch Chat")

  const ensured = await workspaces.ensureRoot()
  assert.ok(ensured.ok, "expected ok, got " + JSON.stringify(ensured))
  if (!ensured.ok) return
  assert.strictEqual(ensured.value.root, root)
  assert.strictEqual(ensured.value.created, true)
  assert.strictEqual(ensured.value.git, true)
  assert.strictEqual(settings.state.root, root, "the default root was not persisted")
  assert.deepStrictEqual(settings.updates, [{ root }])
  assert.deepStrictEqual(fsState.mkdirs, [root])
  assert.deepStrictEqual(fsState.gitInits, [root])
})

test("ensureRoot: a configured root wins and is not persisted again", async () => {
  const root = joinPath(joinPath(BASE, "Elsewhere"), "Chats")
  const { workspaces, fsState, settings } = make({ root, fsState: { existing: new Set([root]) } })

  const ensured = await workspaces.ensureRoot()
  assert.ok(ensured.ok, "expected ok, got " + JSON.stringify(ensured))
  if (!ensured.ok) return
  assert.strictEqual(ensured.value.root, root)
  assert.strictEqual(ensured.value.created, false)
  assert.deepStrictEqual(settings.updates, [])
  assert.deepStrictEqual(fsState.mkdirs, [root])
})

test("ensureRoot: an existing .git is never re-initialized (root inside another repo)", async () => {
  const root = joinPath(BASE, "Scratch Chat")
  const git = joinPath(root, ".git")
  const { workspaces, fsState } = make({
    root,
    fsState: { existing: new Set([root, git]) },
  })

  const ensured = await workspaces.ensureRoot()
  assert.ok(ensured.ok, "expected ok, got " + JSON.stringify(ensured))
  if (!ensured.ok) return
  assert.strictEqual(ensured.value.git, true)
  assert.deepStrictEqual(fsState.gitInits, [], "git init was retried over an existing repo")
})

test("ensureRoot: without a root and without localAppData it reports root.unavailable", async () => {
  const { workspaces, fsState } = make({ fsState: { base: "" } })
  expectCode(await workspaces.ensureRoot(), "root.unavailable")
  assert.deepStrictEqual(fsState.mkdirs, [])
})

test("ensureRoot: a denied mkdir is path.notWritable", async () => {
  const root = joinPath(BASE, "Scratch Chat")
  const { workspaces } = make({ fsState: { deny: new Set([root]) } })
  expectCode(await workspaces.ensureRoot(), "path.notWritable")
})

test("ensureRoot: a failed git init is git.failed", async () => {
  const { workspaces } = make({ fsState: { gitInitOk: false } })
  expectCode(await workspaces.ensureRoot(), "git.failed")
})

test("ensureRoot: a denied default mkdir is not persisted, and a retry persists it once", async () => {
  const root = joinPath(BASE, "Scratch Chat")
  const { workspaces, fsState, settings } = make({ fsState: { deny: new Set([root]) } })

  expectCode(await workspaces.ensureRoot(), "path.notWritable")
  assert.deepStrictEqual(settings.updates, [], "the default root was persisted before it existed")

  fsState.deny.delete(root)
  const retried = await workspaces.ensureRoot()
  assert.ok(retried.ok, "expected ok, got " + JSON.stringify(retried))
  assert.deepStrictEqual(settings.updates, [{ root }])
})

test("ensureRoot: an explicit missing root is created on first use and never persisted", async () => {
  const root = joinPath(joinPath(BASE, "Elsewhere"), "Chats")
  const { workspaces, fsState, settings } = make({ root })

  const ensured = await workspaces.ensureRoot()
  assert.ok(ensured.ok, "expected ok, got " + JSON.stringify(ensured))
  if (!ensured.ok) return
  assert.strictEqual(ensured.value.root, root)
  assert.strictEqual(ensured.value.created, true)
  assert.deepStrictEqual(fsState.mkdirs, [root])
  assert.deepStrictEqual(fsState.gitInits, [root])
  assert.deepStrictEqual(settings.updates, [])
})

test("ensureRoot: an explicit root that cannot be created fails with its code and path", async () => {
  const root = joinPath(BASE, "Elsewhere")
  const { workspaces } = make({ root, fsState: { deny: new Set([root]) } })

  const ensured = await workspaces.ensureRoot()
  assert.strictEqual(ensured.ok, false)
  if (ensured.ok) return
  assert.strictEqual(ensured.code, "path.notWritable")
  assert.strictEqual(ensured.detail, root)
})

test("ensureRoot: concurrent calls share one run, so git init happens once", async () => {
  let release: () => void = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const root = joinPath(BASE, "Scratch Chat")
  const { workspaces, fsState } = make({ fsState: { gate } })

  const first = workspaces.ensureRoot()
  const second = workspaces.ensureRoot()
  assert.strictEqual(second, first, "the second call did not join the run in flight")

  release()
  const [a, b] = await Promise.all([first, second])
  assert.ok(a.ok && b.ok, "both callers should see the same success")
  assert.deepStrictEqual(fsState.mkdirs, [root])
  assert.deepStrictEqual(fsState.gitInits, [root], "git init ran twice on the same root")

  // Once settled the slot is free: a later call runs again (the root exists, so git is not retried).
  const later = await workspaces.ensureRoot()
  assert.ok(later.ok)
  assert.deepStrictEqual(fsState.mkdirs, [root, root])
  assert.deepStrictEqual(fsState.gitInits, [root])
})

test("newScratchChat: creates a dated folder and opens the draft with the prompt", async () => {
  const { workspaces, fsState, draft, settings } = make()
  const root = joinPath(BASE, "Scratch Chat")
  const expected = joinPath(root, workspaceName(STAMP, "Hola mundo"))

  const made = await workspaces.newScratchChat({ prompt: "Hola mundo" })
  assert.ok(made.ok, "expected ok, got " + JSON.stringify(made))
  if (!made.ok) return
  assert.strictEqual(made.value.directory, expected)
  assert.ok(fsState.existing.has(expected), "the folder was not created")
  assert.deepStrictEqual(draft.opened, [
    { server: "srv-1", directory: expected, prompt: "Hola mundo" },
  ])
  assert.strictEqual(settings.state.root, root)
})

test("newScratchChat: a taken folder name gets the -2 suffix", async () => {
  const root = joinPath(BASE, "Scratch Chat")
  const first = workspaceName(STAMP, "same")
  const taken = joinPath(root, first)
  const { workspaces, draft } = make({
    root,
    fsState: { existing: new Set([root, joinPath(root, ".git"), taken]) },
  })

  const made = await workspaces.newScratchChat({ prompt: "same" })
  assert.ok(made.ok, "expected ok, got " + JSON.stringify(made))
  if (!made.ok) return
  assert.strictEqual(made.value.directory, joinPath(root, workspaceName(STAMP, "same", [taken])))
  assert.ok(made.value.directory.endsWith("-2"), made.value.directory)
  assert.strictEqual(draft.opened[0]?.directory, made.value.directory)
})

test("newScratchChat: no primary server is server.unavailable and creates nothing", async () => {
  const { workspaces, fsState } = make({ primary: undefined })
  expectCode(await workspaces.newScratchChat({ prompt: "x" }), "server.unavailable")
  assert.strictEqual(fsState.mkdirs.length, 1, "only the root should have been touched")
})

test("newScratchChat: a prompt-less call opens the draft with an empty prompt", async () => {
  const { workspaces, draft } = make({ root: joinPath(BASE, "Chats") })
  const made = await workspaces.newScratchChat({})
  assert.ok(made.ok, "expected ok, got " + JSON.stringify(made))
  assert.strictEqual(draft.opened[0]?.prompt, "")
})

test("open: only folders inside the root (and the root itself) get a draft", async () => {
  const root = joinPath(BASE, "Scratch Chat")
  const inside = joinPath(root, "2026-12-08-chat")
  const { workspaces, draft } = make({
    root,
    fsState: { existing: new Set([root, inside]) },
  })

  workspaces.open(inside, "hola")
  workspaces.open(root, "")
  workspaces.open(OUTSIDE, "x")
  workspaces.open("", "x")

  assert.deepStrictEqual(draft.opened, [
    { server: "srv-1", directory: inside, prompt: "hola" },
    { server: "srv-1", directory: root, prompt: "" },
  ])
})

test("open/list: before any root is known they stay inert", () => {
  const { workspaces, draft } = make({
    rows: [session({ directory: joinPath(joinPath(BASE, "Scratch Chat"), "a") })],
  })

  workspaces.open(joinPath(joinPath(BASE, "Scratch Chat"), "a"), "x")
  assert.deepStrictEqual(draft.opened, [])
  assert.deepStrictEqual(workspaces.list(), [])
})

test("list: filters outside rows, marks the root and sorts by folder then title", async () => {
  const root = joinPath(BASE, "Scratch Chat")
  const atRoot = session({ id: "root", directory: root, title: "Root" })
  const a = session({ id: "a", directory: joinPath(root, "a"), title: "Bee" })
  const b = session({ id: "b", directory: joinPath(root, "b"), title: "Ay" })
  const out = session({ id: "out", directory: OUTSIDE, title: "Out" })
  const { workspaces } = make({
    root,
    fsState: { existing: new Set([root, joinPath(root, ".git")]) },
    rows: [out, b, atRoot, a],
  })

  const rows = workspaces.list()
  assert.deepStrictEqual(
    rows.map((row) => row.session.id),
    ["a", "b", "root"],
  )
  assert.strictEqual(rows[2]?.atRoot, true)
  assert.strictEqual(rows[0]?.atRoot, false)
  assert.strictEqual(rows[0]?.inside, true)
})

test("list: sessions.list throwing yields an empty list", () => {
  const { workspaces } = make({ root: joinPath(BASE, "Scratch Chat") })
  // Replace the port inside a fresh instance to simulate a throwing host list.
  const ports = {
    fs: makeFs().fs,
    settings: makeSettings(joinPath(BASE, "Scratch Chat")).port,
    draft: makeDraft().port,
    sessions: {
      current: () => undefined,
      list: (): readonly SessionView[] => {
        throw new Error("host down")
      },
      primaryServerId: () => "srv-1",
    },
    now: () => STAMP,
  }
  const guarded = createWorkspaces(ports)
  assert.deepStrictEqual(guarded.list(), [])
  assert.deepStrictEqual(workspaces.list(), [])
})

test("open/list: the POSIX root \"/\" contains a chat under /home/me (win32 has no such rule)", () => {
  const posixRootContains: boolean = PLATFORM !== "win32"
  const chat = joinPath(joinPath("/home", "me"), "2026-12-08-chat")
  const { workspaces, draft } = make({ root: "/", rows: [session({ directory: chat })] })

  workspaces.open(chat, "hola")
  assert.strictEqual(draft.opened.length, posixRootContains ? 1 : 0)
  assert.strictEqual(workspaces.list().length, posixRootContains ? 1 : 0)
})


const ROOT = joinPath(BASE, "Scratch Chat")
const PROJECTS = joinPath(BASE, "Projects")

function rootState(): Partial<FsState> {
  return { existing: new Set([ROOT, joinPath(ROOT, ".git")]) }
}

test("adopt: a location creates the final folder, gits it, moves the session and verifies it", async () => {
  const final = joinPath(PROJECTS, "mi-chat")
  const { workspaces, fsState, sdkState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT })],
    fsState: {
      existing: new Set([ROOT, joinPath(ROOT, ".git"), PROJECTS]),
      dirs: new Set([ROOT, PROJECTS]),
    },
  })

  const adopted = await workspaces.adopt({ name: "mi-chat", location: PROJECTS })
  assert.ok(adopted.ok, "expected ok, got " + JSON.stringify(adopted))
  if (!adopted.ok) return
  assert.strictEqual(adopted.value.directory, final)
  assert.ok(fsState.mkdirs.includes(final), "the final folder was not created")
  assert.deepStrictEqual(fsState.gitInits, [final], "the final folder has no repository")
  assert.deepStrictEqual(sdkState.moved, [{ id: "s1", directory: final }])
  assert.deepStrictEqual(sdkState.gets, ["s1"], "the move was not verified")
  assert.deepStrictEqual(fsState.removed, [], "a successful move must never be rolled back")
})

test("adopt: Folder is the container, so Desktop + app1 makes Desktop\\app1", async () => {
  const desktop = joinPath(BASE, "Desktop")
  const final = joinPath(desktop, "app1")
  const { workspaces, fsState, sdkState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT })],
    fsState: {
      existing: new Set([ROOT, joinPath(ROOT, ".git"), desktop]),
      dirs: new Set([ROOT, desktop]),
    },
  })

  const adopted = await workspaces.adopt({ name: "app1", location: desktop })
  assert.ok(adopted.ok, "expected ok, got " + JSON.stringify(adopted))
  if (!adopted.ok) return
  assert.strictEqual(adopted.value.directory, final)
  assert.ok(fsState.mkdirs.includes(final), "the final folder was not created")
  assert.deepStrictEqual(sdkState.moved, [{ id: "s1", directory: final }])
})

test("adopt: a location at or inside the root is rejected before mkdir or move", async () => {
  // Folder is the container and the final folder is Folder + name: inside the root it would stay
  // in the root's project, so it is refused before touching the disk or the session.
  const inside = joinPath(ROOT, "sub")
  const parent = parentPath(ROOT)
  const { workspaces, fsState, sdkState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT })],
    fsState: {
      existing: new Set([ROOT, joinPath(ROOT, ".git"), inside, parent]),
      dirs: new Set([ROOT, inside, parent]),
    },
  })

  expectCode(await workspaces.adopt({ name: "x", location: ROOT }), "convert.sameFolder")
  expectCode(await workspaces.adopt({ name: "x", location: inside }), "convert.sameFolder")
  // Folder outside the root, but the name rebuilds the root itself.
  const rootLeaf = ROOT.split(/[\\/]+/).filter((part) => part !== "").pop() as string
  expectCode(await workspaces.adopt({ name: rootLeaf, location: parent }), "convert.sameFolder")

  assert.deepStrictEqual(sdkState.moved, [], "the session was moved")
  assert.strictEqual(fsState.mkdirs.includes(joinPath(ROOT, "x")), false, "a folder was made")
  assert.strictEqual(fsState.mkdirs.includes(joinPath(inside, "x")), false, "a folder was made")
  assert.deepStrictEqual(
    fsState.mkdirs.filter((path) => path !== ROOT),
    [],
    "a folder was made",
  )
})

test("adopt: a destination that is an ancestor of the root is rejected before mkdir or move", async () => {
  // The destination wraps the root: git init there would put the whole scratch root inside a new
  // repository, exactly what the copy variant already refuses for its source.
  const parent = parentPath(ROOT)
  const grandparent = parentPath(parent)
  const parentLeaf = parent.split(/[\\/]+/).filter((part) => part !== "").pop() as string
  const { workspaces, fsState, sdkState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT })],
    fsState: {
      existing: new Set([ROOT, joinPath(ROOT, ".git"), parent, grandparent]),
      dirs: new Set([ROOT, parent, grandparent]),
    },
  })

  expectCode(await workspaces.adopt({ name: parentLeaf, location: grandparent }), "convert.sameFolder")
  assert.deepStrictEqual(sdkState.moved, [], "the session was moved")
  assert.deepStrictEqual(
    fsState.mkdirs.filter((path) => path !== ROOT),
    [],
    "a folder was made",
  )
})

test("adopt: a location that does not exist is path.missing and moves nothing", async () => {
  const location = joinPath(BASE, "Nope")
  const { workspaces, fsState, sdkState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT })],
    fsState: rootState(),
  })

  expectCode(await workspaces.adopt({ name: "x", location }), "path.missing")
  assert.deepStrictEqual(sdkState.moved, [])
  assert.strictEqual(fsState.mkdirs.includes(joinPath(location, "x")), false)
})

test("adopt: a location that is a file is path.notDirectory", async () => {
  const location = joinPath(BASE, "file.txt")
  const { workspaces, sdkState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT })],
    fsState: { existing: new Set([ROOT, joinPath(ROOT, ".git"), location]) },
  })

  expectCode(await workspaces.adopt({ name: "x", location }), "path.notDirectory")
  assert.deepStrictEqual(sdkState.moved, [])
})

test("adopt: an existing empty final folder is reused without mkdirs, and gits it", async () => {
  const final = joinPath(PROJECTS, "mi-chat")
  const { workspaces, fsState, sdkState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT })],
    fsState: {
      existing: new Set([ROOT, joinPath(ROOT, ".git"), PROJECTS, final]),
      dirs: new Set([ROOT, PROJECTS, final]),
    },
  })

  const adopted = await workspaces.adopt({ name: "mi-chat", location: PROJECTS })
  assert.ok(adopted.ok, "expected ok, got " + JSON.stringify(adopted))
  assert.strictEqual(fsState.mkdirs.includes(final), false, "an existing folder was created again")
  assert.deepStrictEqual(fsState.gitInits, [final])
  assert.deepStrictEqual(sdkState.moved, [{ id: "s1", directory: final }])
})

test("adopt: an existing non-empty final folder is target.exists and moves nothing", async () => {
  const final = joinPath(PROJECTS, "mi-chat")
  const { workspaces, fsState, sdkState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT })],
    fsState: {
      existing: new Set([ROOT, joinPath(ROOT, ".git"), PROJECTS, final]),
      dirs: new Set([ROOT, PROJECTS, final]),
      nonEmpty: new Set([final]),
    },
  })

  expectCode(await workspaces.adopt({ name: "mi-chat", location: PROJECTS }), "target.exists")
  assert.deepStrictEqual(sdkState.moved, [])
  assert.deepStrictEqual(fsState.gitInits, [])
  assert.deepStrictEqual(fsState.removed, [])
})

test("adopt: a destination already inside a Git work tree is not given a nested repository", async () => {
  const final = joinPath(PROJECTS, "mi-chat")
  const { workspaces, fsState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT })],
    fsState: {
      existing: new Set([ROOT, joinPath(ROOT, ".git"), PROJECTS, joinPath(PROJECTS, ".git")]),
      dirs: new Set([ROOT, PROJECTS]),
    },
  })

  const adopted = await workspaces.adopt({ name: "mi-chat", location: PROJECTS })
  assert.ok(adopted.ok, "expected ok, got " + JSON.stringify(adopted))
  assert.deepStrictEqual(fsState.gitInits, [], "a nested repository was initialized")
  assert.ok(fsState.dirs.has(final), "the final folder was not created")
})

test("adopt: a failed git init rolls back only a folder it created", async () => {
  const final = joinPath(PROJECTS, "nueva")
  const { workspaces, fsState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT })],
    fsState: {
      existing: new Set([ROOT, joinPath(ROOT, ".git"), PROJECTS]),
      dirs: new Set([ROOT, PROJECTS]),
      gitInitOk: false,
    },
  })

  expectCode(await workspaces.adopt({ name: "nueva", location: PROJECTS }), "git.failed")
  assert.deepStrictEqual(fsState.removed, [final])
})

test("adopt: a failed git init keeps a reused folder", async () => {
  const final = joinPath(PROJECTS, "mi-chat")
  const { workspaces, fsState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT })],
    fsState: {
      existing: new Set([ROOT, joinPath(ROOT, ".git"), PROJECTS, final]),
      dirs: new Set([ROOT, PROJECTS, final]),
      gitInitOk: false,
    },
  })

  expectCode(await workspaces.adopt({ name: "mi-chat", location: PROJECTS }), "git.failed")
  assert.deepStrictEqual(fsState.removed, [], "a reused folder was deleted")
})

test("adopt: a failed move never deletes a reused folder", async () => {
  const final = joinPath(PROJECTS, "mi-chat")
  const { workspaces, fsState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT })],
    fsState: {
      existing: new Set([ROOT, joinPath(ROOT, ".git"), PROJECTS, final]),
      dirs: new Set([ROOT, PROJECTS, final]),
    },
    sdk: { moveCode: "session.move.failed" },
  })

  expectCode(await workspaces.adopt({ name: "mi-chat", location: PROJECTS }), "move.failed")
  assert.strictEqual(fsState.mkdirs.includes(final), false)
  assert.deepStrictEqual(fsState.removed, [], "a reused folder was deleted")
  assert.strictEqual(fsState.existing.has(final), true)
})

test("adopt: a failed move keeps a folder it created too", async () => {
  const final = joinPath(PROJECTS, "nueva")
  const { workspaces, fsState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT })],
    fsState: {
      existing: new Set([ROOT, joinPath(ROOT, ".git"), PROJECTS]),
      dirs: new Set([ROOT, PROJECTS]),
    },
    sdk: { moveCode: "session.move.failed" },
  })

  expectCode(await workspaces.adopt({ name: "nueva", location: PROJECTS }), "move.failed")
  // Same rule as the copy variant: after the move request nothing is removed.
  assert.deepStrictEqual(fsState.removed, [])
  assert.strictEqual(fsState.existing.has(final), true)
})

test("adopt: an invalid name with a location is rejected before the disk", async () => {
  const { workspaces, fsState, sdkState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT })],
    fsState: {
      existing: new Set([ROOT, joinPath(ROOT, ".git"), PROJECTS]),
      dirs: new Set([ROOT, PROJECTS]),
    },
  })

  expectCode(await workspaces.adopt({ name: "a:b", location: PROJECTS }), "name.illegalChars")
  // Same order as the copy variant: an invalid name wins over an invalid location.
  expectCode(await workspaces.adopt({ name: "a:b", location: "relative" }), "name.illegalChars")
  expectCode(await workspaces.adopt({ name: "CON", location: PROJECTS }), "name.reservedWord")
  expectCode(await workspaces.adopt({ name: "", location: PROJECTS }), "name.empty")
  assert.deepStrictEqual(sdkState.moved, [])
  assert.deepStrictEqual(fsState.mkdirs.filter((path) => path !== ROOT), [])
})

test("adopt: a session outside the root (or in a subfolder) is adopted.nothing", async () => {
  const outside = make({
    root: ROOT,
    rows: [session({ directory: OUTSIDE })],
    fsState: rootState(),
  })
  expectCode(await outside.workspaces.adopt({ name: "x", location: PROJECTS }), "adopted.nothing")
  assert.deepStrictEqual(outside.fsState.mkdirs.filter((p) => p !== ROOT), [], "nothing was created")
  assert.deepStrictEqual(outside.sdkState.moved, [])

  const nested = make({
    root: ROOT,
    rows: [session({ directory: joinPath(ROOT, "2026-12-08-chat") })],
    fsState: rootState(),
  })
  expectCode(await nested.workspaces.adopt({ name: "x", location: PROJECTS }), "adopted.nothing")
  assert.deepStrictEqual(nested.sdkState.moved, [])
})

test("adopt: without a current session there is nothing to adopt", async () => {
  const { workspaces, fsState } = make({ root: ROOT, fsState: rootState() })
  expectCode(await workspaces.adopt({ name: "x", location: PROJECTS }), "adopted.nothing")
  assert.deepStrictEqual(fsState.mkdirs, [], "the disk was touched for a missing session")
})

test("adopt: a busy session is session.busy and no folder is made", async () => {
  const { workspaces, fsState, sdkState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT, busy: true })],
    fsState: rootState(),
  })

  expectCode(await workspaces.adopt({ name: "x", location: PROJECTS }), "session.busy")
  assert.deepStrictEqual(fsState.mkdirs, [])
  assert.deepStrictEqual(sdkState.moved, [])
})

test("adopt: a failed move keeps the folder, and a retry is target.exists", async () => {
  const final = joinPath(PROJECTS, "chat")
  const { workspaces, fsState, sdkState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT, title: "Chat" })],
    fsState: {
      existing: new Set([ROOT, joinPath(ROOT, ".git"), PROJECTS]),
      dirs: new Set([ROOT, PROJECTS]),
    },
    sdk: { moveCode: "session.move.failed" },
  })

  expectCode(await workspaces.adopt({ name: "chat", location: PROJECTS }), "move.failed")
  // The server may already point at the folder even when the answer is lost: nothing is removed.
  assert.deepStrictEqual(fsState.removed, [], "the folder of a failed move was deleted")
  assert.strictEqual(fsState.existing.has(final), true)

  // A retry under the same name is refused with its own message instead of silently reusing it.
  expectCode(await workspaces.adopt({ name: "chat", location: PROJECTS }), "target.exists")
  assert.deepStrictEqual(sdkState.moved, [], "the retry moved the session again")
})

test("adopt: a move the server reports as a missing session keeps Rune's code", async () => {
  const { workspaces, fsState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT })],
    fsState: {
      existing: new Set([ROOT, joinPath(ROOT, ".git"), PROJECTS]),
      dirs: new Set([ROOT, PROJECTS]),
    },
    sdk: { moveCode: "session.notFound" },
  })

  expectCode(await workspaces.adopt({ name: "x", location: PROJECTS }), "session.notFound")
  assert.strictEqual(fsState.removed.length, 0, "the folder of a failed move was deleted")
})

test("adopt: a move whose verification disagrees never deletes the folder", async () => {
  const { workspaces, fsState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT })],
    fsState: {
      existing: new Set([ROOT, joinPath(ROOT, ".git"), PROJECTS]),
      dirs: new Set([ROOT, PROJECTS]),
    },
    sdk: { reported: ROOT },
  })

  expectCode(await workspaces.adopt({ name: "x", location: PROJECTS }), "move.failed")
  assert.deepStrictEqual(fsState.removed, [], "the folder was removed after a successful move")
})

test("adopt: a verification that cannot be read never deletes the folder either", async () => {
  const { workspaces, fsState, sdkState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT })],
    fsState: {
      existing: new Set([ROOT, joinPath(ROOT, ".git"), PROJECTS]),
      dirs: new Set([ROOT, PROJECTS]),
    },
    sdk: { getFails: true },
  })

  expectCode(await workspaces.adopt({ name: "x", location: PROJECTS }), "move.failed")
  assert.deepStrictEqual(fsState.removed, [])
  assert.deepStrictEqual(sdkState.moved.length, 1, "the move was sent")
})

test("adopt: without a client port it fails closed and keeps the folder", async () => {
  const { fs, state } = makeFs({
    existing: new Set([ROOT, joinPath(ROOT, ".git"), PROJECTS]),
    dirs: new Set([ROOT, PROJECTS]),
  })
  const workspaces = createWorkspaces({
    fs,
    settings: makeSettings(ROOT).port,
    draft: makeDraft().port,
    sessions: makeSessions([session({ directory: ROOT })], "srv-1"),
    now: () => STAMP,
  })

  expectCode(await workspaces.adopt({ name: "x", location: PROJECTS }), "move.failed")
  assert.strictEqual(state.removed.length, 0)
})
