import assert from "node:assert/strict"
import { test } from "node:test"
import { createProjects } from "../src/flows/projects.ts"
import { fail, ok, type Result } from "../src/shared/result.ts"
import { joinPath } from "../src/shared/paths.ts"
import type {
  ClientPorts,
  DraftPort,
  ScratchFsPort,
  SessionClientPort,
  SessionsPort,
} from "../src/shared/types.ts"

// In-memory doubles for fs, settings, draft, sessions and the session client.

const BASE = "C:\\Users\\someone\\AppData\\Local"
const DEFAULT_PARENT = joinPath(BASE, "Scratch-Chat-Projects")

interface FsState {
  base: string
  existing: Set<string>
  deny: Set<string>
  mkdirs: string[]
}

function makeFs(init: Partial<FsState> = {}): { fs: ScratchFsPort; state: FsState } {
  const state: FsState = {
    base: BASE,
    existing: new Set<string>(),
    deny: new Set<string>(),
    mkdirs: [],
    ...init,
  }
  const fs: ScratchFsPort = {
    localAppData: async (): Promise<string> => state.base,
    exists: async (path: string): Promise<boolean> => state.existing.has(path),
    isDirectory: async (path: string): Promise<boolean> => state.existing.has(path),
    mkdirs: async (path: string): Promise<boolean> => {
      state.mkdirs.push(path)
      if (state.deny.has(path)) return false
      state.existing.add(path)
      return true
    },
    copyTree: async (): Promise<boolean> => true,
    removeTree: async (): Promise<boolean> => true,
    gitInit: async (): Promise<boolean> => true,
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

function settingsPort(location: string | null) {
  return {
    settings: () => ({ root: null, showActions: true, location }),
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
    settings: settingsPort(overrides.location === undefined ? null : overrides.location),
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
  assert.deepStrictEqual(calls.vcsInit, [directory])
  assert.deepStrictEqual(draft.opened, [{ server: "srv-1", directory, prompt: "" }])
})

test("create: a failed git init is non-blocking and rides back as a warning", async () => {
  const { projects, fsState, draft } = make({
    vcs: async () => fail("git.missing", "git not found"),
  })
  const directory = joinPath(DEFAULT_PARENT, "demo")

  const made = await projects.create({ name: "demo", location: DEFAULT_PARENT })
  assert.ok(made.ok, "expected ok, got " + JSON.stringify(made))
  if (!made.ok) return
  assert.strictEqual(made.value.git, false)
  assert.strictEqual(made.value.warning, "git.missing")
  assert.ok(fsState.existing.has(directory), "the folder was rolled back")
  assert.deepStrictEqual(draft.opened, [{ server: "srv-1", directory, prompt: "" }])
})

test("create: vcs conflict (409, already a repo) is success, not a warning", async () => {
  const { projects } = make({ vcs: async () => ok<"initialized" | "already">("already") })
  const made = await projects.create({ name: "demo", location: DEFAULT_PARENT })
  assert.ok(made.ok, "expected ok, got " + JSON.stringify(made))
  if (!made.ok) return
  assert.strictEqual(made.value.git, true)
  assert.strictEqual(made.value.warning, undefined)
})

test("create: a vcs conflict code returned as a failure stays non-blocking", async () => {
  const { projects, draft } = make({ vcs: async () => fail("vcs.conflict") })
  const made = await projects.create({ name: "demo", location: DEFAULT_PARENT })
  assert.ok(made.ok, "expected ok, got " + JSON.stringify(made))
  if (!made.ok) return
  assert.strictEqual(made.value.git, false)
  assert.strictEqual(made.value.warning, "vcs.conflict")
  assert.strictEqual(draft.opened.length, 1)
})

test("create: an existing folder is name.exists and is not touched", async () => {
  const directory = joinPath(DEFAULT_PARENT, "demo")
  const { projects, fsState, calls } = make({
    fsState: { existing: new Set([DEFAULT_PARENT, directory]) },
  })
  expectCode(await projects.create({ name: "demo", location: DEFAULT_PARENT }), "name.exists")
  assert.strictEqual(fsState.mkdirs.includes(directory), false)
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
  assert.deepStrictEqual(draft.opened, [])
})
