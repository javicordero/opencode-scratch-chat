import assert from "node:assert/strict"
import { test } from "node:test"
import { createWorkspaces, type Bookkeeping } from "../src/flows/workspaces.ts"
import { isInsideRoot, joinPath, parentPath, workspaceName } from "../src/shared/paths.ts"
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

const BASE = "C:\\Users\\someone\\AppData\\Local"
const STAMP = Date.UTC(2026, 11, 8, 10, 0, 0)

interface FsState {
  base: string
  existing: Set<string>
  dirs: Set<string>
  deny: Set<string>
  mkdirs: string[]
  gitInits: string[]
  removed: string[]
  checked: [string, string][]
  locked: Set<string>
  gitInitOk: boolean
  // When set, mkdirs waits on it so a test can hold a root check in flight.
  gate: Promise<void> | null
}

function makeFs(init: Partial<FsState> = {}): { fs: ScratchFsPort; state: FsState } {
  const state: FsState = {
    base: BASE,
    existing: new Set<string>(),
    dirs: new Set<string>(),
    deny: new Set<string>(),
    mkdirs: [],
    gitInits: [],
    removed: [],
    checked: [],
    locked: new Set<string>(),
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
    copyTree: async (): Promise<boolean> => true,
    removeTree: async (path: string): Promise<boolean> => {
      state.removed.push(path)
      state.existing.delete(path)
      return true
    },
    // Realpath semantics of the host: only a path inside the root, and not the root, is deleted.
    removeTreeChecked: async (path: string, root: string): Promise<boolean> => {
      state.checked.push([path, root])
      if (state.locked.has(path)) return false
      if (!isInsideRoot(root, path)) return false
      state.existing.delete(path)
      return true
    },
    gitInit: async (path: string): Promise<boolean> => {
      state.gitInits.push(path)
      if (!state.gitInitOk) return false
      state.existing.add(joinPath(path, ".git"))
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

interface BookkeepingState {
  added: string[]
  cleared: string[]
}

function makeBookkeeping(): { port: Bookkeeping; state: BookkeepingState } {
  const state: BookkeepingState = { added: [], cleared: [] }
  const port: Bookkeeping = {
    addPendingDelete: (directory: string): void => {
      state.added.push(directory)
    },
    clearPendingDelete: (directory: string): void => {
      state.cleared.push(directory)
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
  removeCode: string | null
  removed: string[]
}

function makeClients(init: Partial<SdkState> = {}): { clients: ClientPorts; state: SdkState } {
  const state: SdkState = {
    moveCode: null,
    getFails: false,
    getBusy: false,
    reported: null,
    moved: [],
    gets: [],
    removeCode: null,
    removed: [],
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
    sessionRemove: async (sessionId: string): Promise<Result<null>> => {
      state.removed.push(sessionId)
      if (state.removeCode) return fail(state.removeCode, sessionId)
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
  const bookkeeping = makeBookkeeping()
  const workspaces = createWorkspaces({
    fs,
    settings: settings.port,
    draft: draft.port,
    sessions,
    clients: clients.clients,
    bookkeeping: bookkeeping.port,
    now: () => STAMP,
  })
  return {
    workspaces,
    fsState: state,
    settings,
    draft: draft.state,
    sdkState: clients.state,
    bookkeeping: bookkeeping.state,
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
  workspaces.open("C:\\Other\\chat", "x")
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
  const out = session({ id: "out", directory: "C:\\Other\\chat", title: "Out" })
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


const ROOT = joinPath(BASE, "Scratch Chat")

function rootState(): Partial<FsState> {
  return { existing: new Set([ROOT, joinPath(ROOT, ".git")]) }
}

test("adopt: a location creates the final folder, moves the session and verifies it", async () => {
  const location = joinPath(BASE, "Projects")
  const final = joinPath(location, "mi-chat")
  const { workspaces, fsState, sdkState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT })],
    fsState: {
      existing: new Set([ROOT, joinPath(ROOT, ".git"), location]),
      dirs: new Set([ROOT, location]),
    },
  })

  const adopted = await workspaces.adopt({ name: "mi-chat", location })
  assert.ok(adopted.ok, "expected ok, got " + JSON.stringify(adopted))
  if (!adopted.ok) return
  assert.strictEqual(adopted.value.directory, final)
  assert.ok(fsState.mkdirs.includes(final), "the final folder was not created")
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

test("adopt: an existing final folder is reused without mkdirs", async () => {
  const location = joinPath(BASE, "Projects")
  const final = joinPath(location, "mi-chat")
  const { workspaces, fsState, sdkState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT })],
    fsState: {
      existing: new Set([ROOT, joinPath(ROOT, ".git"), location, final]),
      dirs: new Set([ROOT, location, final]),
    },
  })

  const adopted = await workspaces.adopt({ name: "mi-chat", location })
  assert.ok(adopted.ok, "expected ok, got " + JSON.stringify(adopted))
  assert.strictEqual(fsState.mkdirs.includes(final), false, "an existing folder was created again")
  assert.deepStrictEqual(sdkState.moved, [{ id: "s1", directory: final }])
})

test("adopt: a failed move never deletes a reused folder", async () => {
  const location = joinPath(BASE, "Projects")
  const final = joinPath(location, "mi-chat")
  const { workspaces, fsState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT })],
    fsState: {
      existing: new Set([ROOT, joinPath(ROOT, ".git"), location, final]),
      dirs: new Set([ROOT, location, final]),
    },
    sdk: { moveCode: "session.move.failed" },
  })

  expectCode(await workspaces.adopt({ name: "mi-chat", location }), "move.failed")
  assert.strictEqual(fsState.mkdirs.includes(final), false)
  assert.deepStrictEqual(fsState.removed, [], "a reused folder was deleted")
  assert.strictEqual(fsState.existing.has(final), true)
})

test("adopt: a failed move rolls back only a folder it created", async () => {
  const location = joinPath(BASE, "Projects")
  const final = joinPath(location, "nueva")
  const { workspaces, fsState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT })],
    fsState: {
      existing: new Set([ROOT, joinPath(ROOT, ".git"), location]),
      dirs: new Set([ROOT, location]),
    },
    sdk: { moveCode: "session.move.failed" },
  })

  expectCode(await workspaces.adopt({ name: "nueva", location }), "move.failed")
  assert.deepStrictEqual(fsState.removed, [final])
  assert.strictEqual(fsState.existing.has(final), false)
})

test("adopt: an invalid name with a location is rejected before the disk", async () => {
  const location = joinPath(BASE, "Projects")
  const { workspaces, fsState, sdkState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT })],
    fsState: {
      existing: new Set([ROOT, joinPath(ROOT, ".git"), location]),
      dirs: new Set([ROOT, location]),
    },
  })

  expectCode(await workspaces.adopt({ name: "a:b", location }), "name.illegalChars")
  expectCode(await workspaces.adopt({ location }), "name.empty")
  assert.deepStrictEqual(sdkState.moved, [])
  assert.deepStrictEqual(fsState.mkdirs.filter((path) => path !== ROOT), [])
})

test("adopt: a session at the root moves into a fresh dated folder", async () => {
  const { workspaces, fsState, sdkState, draft } = make({
    root: ROOT,
    rows: [session({ id: "s1", directory: ROOT, title: "Hola mundo" })],
    fsState: rootState(),
  })
  const expected = joinPath(ROOT, workspaceName(STAMP, "Hola mundo"))

  const adopted = await workspaces.adopt()
  assert.ok(adopted.ok, "expected ok, got " + JSON.stringify(adopted))
  if (!adopted.ok) return
  assert.strictEqual(adopted.value.directory, expected)
  assert.ok(fsState.dirs.has(expected), "the folder was not created")
  assert.deepStrictEqual(sdkState.moved, [{ id: "s1", directory: expected }])
  assert.deepStrictEqual(sdkState.gets, ["s1"], "the move was not verified")
  assert.deepStrictEqual(fsState.removed, [], "a successful move must never be rolled back")
  assert.deepStrictEqual(draft.opened, [], "adopt opens no draft")
})

test("adopt: an explicit free name is validated and used as is", async () => {
  const { workspaces, sdkState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT, title: "Chat" })],
    fsState: rootState(),
  })

  const adopted = await workspaces.adopt("mi-chat")
  assert.ok(adopted.ok, "expected ok, got " + JSON.stringify(adopted))
  if (!adopted.ok) return
  assert.strictEqual(adopted.value.directory, joinPath(ROOT, "mi-chat"))
  assert.deepStrictEqual(sdkState.moved, [{ id: "s1", directory: joinPath(ROOT, "mi-chat") }])
})

test("adopt: an explicit name that is already used is name.exists and touches nothing", async () => {
  const taken = joinPath(ROOT, "mi-chat")
  const { workspaces, sdkState, fsState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT })],
    fsState: { existing: new Set([ROOT, joinPath(ROOT, ".git"), taken]) },
  })

  expectCode(await workspaces.adopt("mi-chat"), "name.exists")
  assert.deepStrictEqual(sdkState.moved, [])
  assert.deepStrictEqual(fsState.removed, [])
})

test("adopt: an invalid explicit name is rejected with the path helper code", async () => {
  const { workspaces, sdkState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT })],
    fsState: rootState(),
  })

  expectCode(await workspaces.adopt("a:b"), "name.illegalChars")
  expectCode(await workspaces.adopt("CON"), "name.reservedWord")
  assert.deepStrictEqual(sdkState.moved, [])
})

test("adopt: a session outside the root (or in a subfolder) is adopted.nothing", async () => {
  const outside = make({ root: ROOT, rows: [session({ directory: "C:\\Other\\chat" })], fsState: rootState() })
  expectCode(await outside.workspaces.adopt(), "adopted.nothing")
  assert.deepStrictEqual(outside.fsState.mkdirs.filter((p) => p !== ROOT), [], "nothing was created")
  assert.deepStrictEqual(outside.sdkState.moved, [])

  const nested = make({
    root: ROOT,
    rows: [session({ directory: joinPath(ROOT, "2026-12-08-chat") })],
    fsState: rootState(),
  })
  expectCode(await nested.workspaces.adopt(), "adopted.nothing")
  assert.deepStrictEqual(nested.sdkState.moved, [])
})

test("adopt: without a current session there is nothing to adopt", async () => {
  const { workspaces, fsState } = make({ root: ROOT, fsState: rootState() })
  expectCode(await workspaces.adopt(), "adopted.nothing")
  assert.deepStrictEqual(fsState.mkdirs, [], "the disk was touched for a missing session")
})

test("adopt: a busy session is session.busy and no folder is made", async () => {
  const { workspaces, fsState, sdkState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT, busy: true })],
    fsState: rootState(),
  })

  expectCode(await workspaces.adopt(), "session.busy")
  assert.deepStrictEqual(fsState.mkdirs, [])
  assert.deepStrictEqual(sdkState.moved, [])
})

test("adopt: a failed move rolls the new folder back", async () => {
  const expected = joinPath(ROOT, workspaceName(STAMP, "Chat"))
  const { workspaces, fsState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT, title: "Chat" })],
    fsState: rootState(),
    sdk: { moveCode: "session.move.failed" },
  })

  expectCode(await workspaces.adopt(), "move.failed")
  assert.deepStrictEqual(fsState.removed, [expected], "the folder of a failed move was kept")
  assert.strictEqual(fsState.existing.has(expected), false)
})

test("adopt: a move the server reports as a missing session keeps Rune's code", async () => {
  const { workspaces, fsState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT })],
    fsState: rootState(),
    sdk: { moveCode: "session.notFound" },
  })

  expectCode(await workspaces.adopt(), "session.notFound")
  assert.strictEqual(fsState.removed.length, 1, "the folder of a failed move was kept")
})

test("adopt: a move whose verification disagrees never deletes the folder", async () => {
  const { workspaces, fsState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT })],
    fsState: rootState(),
    sdk: { reported: ROOT },
  })

  expectCode(await workspaces.adopt(), "move.failed")
  assert.deepStrictEqual(fsState.removed, [], "the folder was removed after a successful move")
})

test("adopt: a verification that cannot be read never deletes the folder either", async () => {
  const { workspaces, fsState, sdkState } = make({
    root: ROOT,
    rows: [session({ directory: ROOT })],
    fsState: rootState(),
    sdk: { getFails: true },
  })

  expectCode(await workspaces.adopt(), "move.failed")
  assert.deepStrictEqual(fsState.removed, [])
  assert.deepStrictEqual(sdkState.moved.length, 1, "the move was sent")
})

test("adopt: without a client port it fails closed and rolls back", async () => {
  const { fs, state } = makeFs(rootState())
  const workspaces = createWorkspaces({
    fs,
    settings: makeSettings(ROOT).port,
    draft: makeDraft().port,
    sessions: makeSessions([session({ directory: ROOT })], "srv-1"),
    now: () => STAMP,
  })

  expectCode(await workspaces.adopt(), "move.failed")
  assert.strictEqual(state.removed.length, 1)
})



// --- remove -----------------------------------------------------------------

test("remove: a folder outside the root, the root itself or an empty path is path.notAbsolute", async () => {
  const outside = make({
    root: ROOT,
    rows: [session({ id: "s1", directory: "C:\\Other\\chat" })],
    fsState: rootState(),
  })
  expectCode(
    await outside.workspaces.remove({ sessionId: "s1", directory: "C:\\Other\\chat" }),
    "path.notAbsolute",
  )
  assert.deepStrictEqual(outside.fsState.checked, [], "the disk was touched")
  assert.deepStrictEqual(outside.sdkState.removed, [])

  const atRoot = make({ root: ROOT, rows: [session({ id: "s1", directory: ROOT })], fsState: rootState() })
  expectCode(await atRoot.workspaces.remove({ sessionId: "s1", directory: ROOT }), "path.notAbsolute")
  assert.deepStrictEqual(atRoot.fsState.checked, [])

  const empty = make({ root: ROOT, rows: [], fsState: rootState() })
  expectCode(await empty.workspaces.remove({ sessionId: "s1", directory: "" }), "path.notAbsolute")
  assert.deepStrictEqual(empty.fsState.checked, [])
})

test("remove: a busy session is session.busy and nothing is touched", async () => {
  const directory = joinPath(ROOT, "2026-12-08-chat")
  const { workspaces, fsState, sdkState, bookkeeping } = make({
    root: ROOT,
    rows: [session({ id: "s1", directory, busy: true })],
    fsState: { existing: new Set([ROOT, joinPath(ROOT, ".git"), directory]) },
  })

  expectCode(await workspaces.remove({ sessionId: "s1", directory }), "session.busy")
  assert.deepStrictEqual(sdkState.removed, [], "the session was deleted while busy")
  assert.deepStrictEqual(fsState.checked, [], "the folder was touched while busy")
  assert.deepStrictEqual(bookkeeping.added, [])
  assert.strictEqual(fsState.existing.has(directory), true)
})

test("remove: deletes the session and then the folder, clearing any pending delete", async () => {
  const directory = joinPath(ROOT, "2026-12-08-chat")
  const { workspaces, fsState, sdkState, bookkeeping } = make({
    root: ROOT,
    rows: [session({ id: "s1", directory })],
    fsState: { existing: new Set([ROOT, joinPath(ROOT, ".git"), directory]) },
  })

  const removed = await workspaces.remove({ sessionId: "s1", directory })
  assert.ok(removed.ok, "expected ok, got " + JSON.stringify(removed))
  assert.strictEqual(removed.ok ? removed.value : "x", null)
  assert.deepStrictEqual(sdkState.removed, ["s1"])
  assert.deepStrictEqual(fsState.checked, [[directory, ROOT]], "the removal was not root-checked")
  assert.strictEqual(fsState.existing.has(directory), false)
  assert.deepStrictEqual(bookkeeping.cleared, [directory])
  assert.deepStrictEqual(bookkeeping.added, [])
})

test("remove: a locked folder is delete.locked and goes to the pending deletes", async () => {
  const directory = joinPath(ROOT, "2026-12-08-chat")
  const { workspaces, fsState, sdkState, bookkeeping } = make({
    root: ROOT,
    rows: [session({ id: "s1", directory })],
    fsState: {
      existing: new Set([ROOT, joinPath(ROOT, ".git"), directory]),
      locked: new Set([directory]),
    },
  })

  expectCode(await workspaces.remove({ sessionId: "s1", directory }), "delete.locked")
  assert.deepStrictEqual(sdkState.removed, ["s1"], "the session should already be gone")
  assert.deepStrictEqual(bookkeeping.added, [directory])
  assert.deepStrictEqual(bookkeeping.cleared, [])
  assert.strictEqual(fsState.existing.has(directory), true, "a locked folder must stay")
})

test("remove: a session the server no longer knows is tolerated and the folder still goes", async () => {
  const directory = joinPath(ROOT, "2026-12-08-chat")
  const { workspaces, fsState, sdkState, bookkeeping } = make({
    root: ROOT,
    rows: [session({ id: "s1", directory })],
    fsState: { existing: new Set([ROOT, joinPath(ROOT, ".git"), directory]) },
    sdk: { removeCode: "session.notFound" },
  })

  const removed = await workspaces.remove({ sessionId: "s1", directory })
  assert.ok(removed.ok, "expected ok, got " + JSON.stringify(removed))
  assert.deepStrictEqual(sdkState.removed, ["s1"])
  assert.strictEqual(fsState.existing.has(directory), false)
  assert.deepStrictEqual(bookkeeping.cleared, [directory])
})

test("remove: any other session error keeps the folder and returns the server code", async () => {
  const directory = joinPath(ROOT, "2026-12-08-chat")
  const { workspaces, fsState, sdkState, bookkeeping } = make({
    root: ROOT,
    rows: [session({ id: "s1", directory })],
    fsState: { existing: new Set([ROOT, joinPath(ROOT, ".git"), directory]) },
    sdk: { removeCode: "session.failed" },
  })

  expectCode(await workspaces.remove({ sessionId: "s1", directory }), "session.failed")
  assert.deepStrictEqual(sdkState.removed, ["s1"])
  assert.deepStrictEqual(fsState.checked, [], "the folder was removed after a failed session delete")
  assert.strictEqual(fsState.existing.has(directory), true)
  assert.deepStrictEqual(bookkeeping.added, [])
  assert.deepStrictEqual(bookkeeping.cleared, [])
})

test("remove: a running turn the routed session does not show is still session.busy", async () => {
  const directory = joinPath(ROOT, "2026-12-08-chat")
  const other = session({ id: "s9", directory: ROOT })
  const { workspaces, fsState, sdkState } = make({
    root: ROOT,
    rows: [other],
    fsState: { existing: new Set([ROOT, joinPath(ROOT, ".git"), directory]) },
    sdk: { getBusy: true },
  })

  expectCode(await workspaces.remove({ sessionId: "s1", directory }), "session.busy")
  assert.deepStrictEqual(sdkState.gets, ["s1"])
  assert.deepStrictEqual(sdkState.removed, [])
  assert.deepStrictEqual(fsState.checked, [])
})
