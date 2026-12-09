import assert from "node:assert/strict"
import { test } from "node:test"
import { createWorkspaces } from "../src/flows/workspaces.ts"
import { joinPath, workspaceName } from "../src/shared/paths.ts"
import type { Result } from "../src/shared/result.ts"
import type {
  DraftPort,
  ScratchFsPort,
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
  gitInitOk: boolean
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
    gitInitOk: true,
    ...init,
  }
  const fs: ScratchFsPort = {
    localAppData: async (): Promise<string> => state.base,
    exists: async (path: string): Promise<boolean> => state.existing.has(path),
    isDirectory: async (path: string): Promise<boolean> => state.dirs.has(path),
    mkdirs: async (path: string): Promise<boolean> => {
      state.mkdirs.push(path)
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
  const state: Settings = { root, showActions: true, location: null }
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
} = {}) {
  const { fs, state } = makeFs(overrides.fsState)
  const settings = makeSettings(overrides.root === undefined ? null : overrides.root)
  const draft = makeDraft()
  const primary: string | undefined = "primary" in overrides ? overrides.primary : "srv-1"
  const sessions = makeSessions(overrides.rows ?? [], primary)
  const workspaces = createWorkspaces({
    fs,
    settings: settings.port,
    draft: draft.port,
    sessions,
    now: () => STAMP,
  })
  return { workspaces, fsState: state, settings, draft: draft.state }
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
