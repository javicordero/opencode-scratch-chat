import assert from "node:assert/strict"
import { test } from "node:test"
import { createConversion } from "../src/flows/conversion.ts"
import { createConvert } from "../src/flows/convert.ts"
import { createWorkspaces } from "../src/flows/workspaces.ts"
import { joinPath } from "../src/shared/paths.ts"
import { ok, type Result } from "../src/shared/result.ts"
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

// Convert to Project dispatches on the origin: the root conversation is moved (adopt), a chat
// folder is copied (convert). Both variants share the destination policy, so the same doubles
// serve the dispatch tests and the existing-folder tests.

// Fixtures use the host's own path model: validateDirectory only accepts absolute paths of
// the machine running the tests, so a Windows drive would be rejected on darwin/linux.
const PLATFORM: "win32" | "darwin" | "linux" =
  process.platform === "win32" ? "win32" : process.platform === "darwin" ? "darwin" : "linux"
const BASE = PLATFORM === "win32" ? "C:\\Users\\someone\\AppData\\Local" : "/home/me"
const ROOT = joinPath(BASE, "Scratch Root")
const FROM = joinPath(ROOT, "2026-12-08-chat")
const PROJECTS = joinPath(BASE, "Projects")
const TO = joinPath(PROJECTS, "mi-chat")
const OUTSIDE = joinPath(BASE, "Other")
const MISSING = joinPath(BASE, "Missing")

interface FsState {
  existing: Set<string>
  dirs: Set<string>
  nonEmpty: Set<string>
  copied: [string, string][]
  mkdirs: string[]
  gitInits: string[]
  removed: string[]
}

function makeFs(init: Partial<FsState> = {}): { fs: ScratchFsPort; state: FsState } {
  const state: FsState = {
    existing: new Set<string>([ROOT, joinPath(ROOT, ".git"), FROM, PROJECTS]),
    dirs: new Set<string>([ROOT, FROM, PROJECTS]),
    nonEmpty: new Set<string>(),
    copied: [],
    mkdirs: [],
    gitInits: [],
    removed: [],
    ...init,
  }
  const fs: ScratchFsPort = {
    localAppData: async (): Promise<string> => BASE,
    exists: async (path: string): Promise<boolean> => state.existing.has(path),
    isDirectory: async (path: string): Promise<boolean> => state.dirs.has(path),
    isEmpty: async (path: string): Promise<boolean> =>
      state.dirs.has(path) && !state.nonEmpty.has(path),
    mkdirs: async (path: string): Promise<boolean> => {
      state.mkdirs.push(path)
      state.existing.add(path)
      state.dirs.add(path)
      return true
    },
    copyTree: async (from: string, to: string): Promise<boolean> => {
      state.copied.push([from, to])
      state.existing.add(to)
      state.dirs.add(to)
      return true
    },
    removeTree: async (path: string): Promise<boolean> => {
      state.removed.push(path)
      state.existing.delete(path)
      state.dirs.delete(path)
      return true
    },
    gitInit: async (path: string): Promise<boolean> => {
      state.gitInits.push(path)
      state.existing.add(joinPath(path, ".git"))
      return true
    },
  }
  return { fs, state }
}

interface SdkState {
  moved: { id: string; directory: string }[]
}

function makeClients(): { clients: ClientPorts; state: SdkState } {
  const state: SdkState = { moved: [] }
  const client: SessionClientPort = {
    locationGet: async () => ok({ project: "", canonical: "" }),
    vcsInit: async () => ok<"initialized" | "already">("already"),
    sessionGet: async (): Promise<Result<{ directory: string; busy: boolean }>> =>
      ok({
        directory: state.moved.length > 0 ? (state.moved[state.moved.length - 1] as { directory: string }).directory : "",
        busy: false,
      }),
    sessionMove: async (id: string, directory: string): Promise<Result<null>> => {
      state.moved.push({ id, directory })
      return ok(null)
    },
    projectList: async () => ok([]),
    projectUpdate: async () => ok(null),
  }
  return { clients: { clientFor: () => client }, state }
}

function make(
  overrides: { fsState?: Partial<FsState>; session?: SessionView | undefined } = {},
) {
  const { fs, state: fsState } = makeFs(overrides.fsState)
  const settingsValue: Settings = { root: ROOT, location: null, initGit: true }
  const settings: SettingsPort = { settings: () => settingsValue, update: () => {} }
  const session: SessionView | undefined =
    "session" in overrides
      ? overrides.session
      : { id: "s1", directory: FROM, title: "Chat", server: "srv", busy: false }
  const sessions: SessionsPort = {
    current: () => session,
    list: () => (session ? [session] : []),
    primaryServerId: () => "srv",
  }
  const draft: DraftPort = { open: () => {} }
  const { clients, state: sdkState } = makeClients()
  const workspaces = createWorkspaces({ fs, settings, draft, sessions, clients })
  const convert = createConvert({ fs, settings, sessions, clients })
  const conversion = createConversion({ convert, workspaces, sessions, settings })
  return { conversion, fsState, sdkState, session }
}

test("the root conversation is moved: no copy, a repository, the session follows", async () => {
  const { conversion, fsState, sdkState, session } = make({
    session: { id: "s1", directory: ROOT, title: "Root chat", server: "srv", busy: false },
  })

  assert.ok(session)
  const converted = await conversion.run(session.id, { name: "mi-chat", location: PROJECTS })
  assert.ok(converted.ok, "expected ok, got " + JSON.stringify(converted))
  if (!converted.ok) return
  assert.strictEqual(converted.value.variant, "move")
  assert.strictEqual(converted.value.directory, TO)
  assert.deepStrictEqual(fsState.copied, [], "the move variant copied the conversation")
  assert.deepStrictEqual(fsState.gitInits, [TO])
  assert.deepStrictEqual(sdkState.moved, [{ id: "s1", directory: TO }])
})

test("a chat folder is copied: copy + repository, then the session follows", async () => {
  const { conversion, fsState, sdkState } = make()

  const converted = await conversion.run("s1", { name: "mi-chat", location: PROJECTS })
  assert.ok(converted.ok, "expected ok, got " + JSON.stringify(converted))
  if (!converted.ok) return
  assert.strictEqual(converted.value.variant, "copy")
  assert.strictEqual(converted.value.directory, TO)
  assert.deepStrictEqual(fsState.copied, [[FROM, TO]])
  assert.deepStrictEqual(fsState.gitInits, [TO])
  assert.deepStrictEqual(sdkState.moved, [{ id: "s1", directory: TO }])
})

test("a conversation outside the root is neither copied nor moved", async () => {
  const { conversion, fsState } = make({
    session: { id: "s1", directory: OUTSIDE, title: "Other", server: "srv", busy: false },
  })

  const converted = await conversion.run("s1", { name: "mi-chat", location: PROJECTS })
  assert.strictEqual(converted.ok, false)
  assert.deepStrictEqual(fsState.copied, [])
  assert.deepStrictEqual(fsState.gitInits, [])
})

test("both variants refuse a non-empty destination", async () => {
  const filled = { existing: new Set([ROOT, joinPath(ROOT, ".git"), FROM, PROJECTS, TO]), dirs: new Set([ROOT, FROM, PROJECTS, TO]), nonEmpty: new Set([TO]) }

  const copied = make({ fsState: filled })
  const first = await copied.conversion.run("s1", { name: "mi-chat", location: PROJECTS })
  assert.strictEqual(first.ok === false && first.code, "target.exists")

  const moved = make({
    fsState: filled,
    session: { id: "s1", directory: ROOT, title: "Root chat", server: "srv", busy: false },
  })
  const second = await moved.conversion.run("s1", { name: "mi-chat", location: PROJECTS })
  assert.strictEqual(second.ok === false && second.code, "target.exists")
  assert.deepStrictEqual(moved.sdkState.moved, [])
})

test("both variants reuse an existing empty destination", async () => {
  const empty = { existing: new Set([ROOT, joinPath(ROOT, ".git"), FROM, PROJECTS, TO]), dirs: new Set([ROOT, FROM, PROJECTS, TO]) }

  const copied = make({ fsState: empty })
  const first = await copied.conversion.run("s1", { name: "mi-chat", location: PROJECTS })
  assert.ok(first.ok, "copy failed: " + JSON.stringify(first))
  assert.deepStrictEqual(copied.fsState.copied, [[FROM, TO]])

  const moved = make({
    fsState: empty,
    session: { id: "s1", directory: ROOT, title: "Root chat", server: "srv", busy: false },
  })
  const second = await moved.conversion.run("s1", { name: "mi-chat", location: PROJECTS })
  assert.ok(second.ok, "move failed: " + JSON.stringify(second))
  assert.strictEqual(moved.fsState.mkdirs.includes(TO), false, "a reused folder was created again")
  assert.deepStrictEqual(moved.sdkState.moved, [{ id: "s1", directory: TO }])
})

test("the destination must leave the scratch root for both variants", async () => {
  const copied = make()
  const first = await copied.conversion.run("s1", { name: "otro", location: ROOT })
  assert.strictEqual(first.ok === false && first.code, "convert.sameFolder")

  const moved = make({
    session: { id: "s1", directory: ROOT, title: "Root chat", server: "srv", busy: false },
  })
  const second = await moved.conversion.run("s1", { name: "otro", location: ROOT })
  assert.strictEqual(second.ok === false && second.code, "convert.sameFolder")
})

test("both variants answer the same code for the same input", async () => {
  for (const directory of [FROM, ROOT]) {
    const { conversion } = make({
      session: { id: "s1", directory, title: "Chat", server: "srv", busy: false },
    })

    const noLocation = await conversion.run("s1", { name: "demo", location: MISSING })
    assert.strictEqual(noLocation.ok === false && noLocation.code, "path.missing", directory)

    // The name is validated first in both variants.
    const order = await conversion.run("s1", { name: "a:b", location: "relative" })
    assert.strictEqual(order.ok === false && order.code, "name.illegalChars", directory)
  }
})
