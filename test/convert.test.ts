import assert from "node:assert/strict"
import { test } from "node:test"
import { createConvert, errorField } from "../src/flows/convert.ts"
import { canConvert } from "../src/shared/actions.ts"
import { joinPath, parentPath } from "../src/shared/paths.ts"
import { fail, ok, type Result } from "../src/shared/result.ts"
import type {
  ClientPorts,
  ScratchFsPort,
  SessionClientPort,
  SessionsPort,
  SessionView,
} from "../src/shared/types.ts"

// In-memory doubles for fs, settings, sessions and the session client.

// The flow validates the destination with the host rules, so the fixtures follow the host:
// drive paths on Windows, POSIX paths on macOS/Linux. joinPath adds each host's separator.
const POSIX: boolean = process.platform !== "win32"
const ROOT: string = POSIX ? "/home/me/Scratch Root" : "C:\\Scratch Root"
const FROM: string = joinPath(ROOT, "2026-12-08-chat")
const OUT: string = POSIX ? "/home/me/Out" : "C:\\Out"
const TO: string = joinPath(OUT, "2026-12-08-chat")
const OUTSIDE: string = POSIX ? "/home/me/Other/chat" : "C:\\Other\\chat"
const MISSING: string = POSIX ? "/home/me/Missing" : "C:\\Missing"

interface FsState {
  existing: Set<string>
  // Paths that exist but are not empty directories (files, or folders with entries).
  nonEmpty: Set<string>
  // Paths that read as files, so isDirectory answers false.
  files: Set<string>
  // Make copyTree leave a file instead of a directory at the destination.
  copyAsFile: boolean
  copyTree: [string, string][]
  removed: string[]
  copyOk: boolean
  gitOk: boolean
  isDir: boolean
  gitInits: string[]
}

function makeFs(init: Partial<FsState> = {}): { fs: ScratchFsPort; state: FsState } {
  const state: FsState = {
    existing: new Set<string>([ROOT, FROM, OUT]),
    nonEmpty: new Set<string>(),
    files: new Set<string>(),
    copyAsFile: false,
    copyTree: [],
    removed: [],
    copyOk: true,
    gitOk: true,
    isDir: true,
    gitInits: [],
    ...init,
  }
  const fs: ScratchFsPort = {
    localAppData: async (): Promise<string> => "C:\\Users\\someone\\AppData\\Local",
    exists: async (path: string): Promise<boolean> => state.existing.has(path),
    isDirectory: async (path: string): Promise<boolean> => !state.files.has(path),
    isEmpty: async (path: string): Promise<boolean> =>
      state.existing.has(path) && !state.nonEmpty.has(path),
    mkdirs: async (path: string): Promise<boolean> => {
      state.existing.add(path)
      return true
    },
    copyTree: async (from: string, to: string): Promise<boolean> => {
      state.copyTree.push([from, to])
      if (state.copyOk) {
        state.existing.add(to)
        if (state.copyAsFile) state.files.add(to)
      }
      return state.copyOk
    },
    removeTree: async (path: string): Promise<boolean> => {
      state.removed.push(path)
      state.existing.delete(path)
      return true
    },
    gitInit: async (path: string): Promise<boolean> => {
      state.gitInits.push(path)
      return state.gitOk
    },
  }
  return { fs, state }
}

interface SdkState {
  moves: { id: string; directory: string }[]
  move: (id: string, directory: string) => Promise<Result<null>>
  reported: string | null
}

function makeClients(init: Partial<SdkState> = {}): { clients: ClientPorts; state: SdkState } {
  const state: SdkState = {
    moves: [],
    move: async (id: string, directory: string): Promise<Result<null>> => {
      state.moves.push({ id, directory })
      return ok(null)
    },
    reported: TO,
    ...init,
  }
  const get = async (): Promise<Result<{ directory: string; busy: boolean }>> =>
    state.reported === null
      ? fail("session.notFound")
      : ok({ directory: state.reported, busy: false })
  const client: SessionClientPort = {
    locationGet: async () => fail("not.used"),
    vcsInit: async () => ok<"initialized" | "already">("initialized"),
    sessionGet: get,
    sessionMove: state.move,
    projectList: async () => ok<readonly { id: string; canonical: string; name: string }[]>([]),
    projectUpdate: async () => ok<null>(null),
  }
  const clients: ClientPorts = { clientFor: () => client }
  return { clients, state }
}

const SESSION: SessionView = {
  id: "ses_convert",
  directory: FROM,
  title: "Chat",
  server: "srv-1",
  busy: false,
}

function makeConvert(overrides: {
  fsState?: Partial<FsState>
  sdk?: Partial<SdkState>
  session?: SessionView | undefined
  root?: string | null
} = {}) {
  const { fs, state: fsState } = makeFs(overrides.fsState)
  const session = "session" in overrides ? overrides.session : SESSION
  const sessions: SessionsPort = {
    current: () => session,
    list: () => [],
    primaryServerId: () => "srv-1",
  }
  const { clients, state: sdkState } = makeClients(overrides.sdk)
  const root: string | null = overrides.root === undefined ? ROOT : overrides.root
  const convert = createConvert({
    fs,
    settings: { settings: () => ({ root, location: null, initGit: true }), update: () => {} },
    sessions,
    clients,
  })
  return { convert, fsState, sdkState }
}

function expectCode(result: Result<unknown>, expected: string): void {
  assert.ok(result, "no Result returned")
  assert.strictEqual(result.ok, false, "expected a failure, got " + JSON.stringify(result))
  assert.strictEqual((result as { code: string }).code, expected)
}

test("plan: the current session must be the one being converted", async () => {
  const other = makeConvert({ session: undefined })
  expectCode(await other.convert.plan("ses_convert", { name: "x", location: OUT }), "session.notFound")

  const wrong = makeConvert({ session: { ...SESSION, id: "ses_other" } })
  expectCode(await wrong.convert.plan("ses_convert", { name: "x", location: OUT }), "session.notFound")
})

test("plan: a busy session is session.busy", async () => {
  const { convert } = makeConvert({ session: { ...SESSION, busy: true } })
  expectCode(await convert.plan(SESSION.id, { name: "x", location: OUT }), "session.busy")
})

test("plan: no root is root.unavailable", async () => {
  const { convert } = makeConvert({ root: null })
  expectCode(await convert.plan(SESSION.id, { name: "x", location: OUT }), "root.unavailable")
})

test("plan: only a folder strictly inside the root converts", async () => {
  const atRoot = makeConvert({ session: { ...SESSION, directory: ROOT } })
  expectCode(await atRoot.convert.plan(SESSION.id, { name: "x", location: OUT }), "convert.sameFolder")

  const outside = makeConvert({ session: { ...SESSION, directory: OUTSIDE } })
  expectCode(await outside.convert.plan(SESSION.id, { name: "x", location: OUT }), "convert.sameFolder")
})

test("plan: a POSIX root is read on every host", async () => {
  // isInsideRoot normalises both separators, so a conversation under a POSIX root is inside it
  // even on Windows; only the destination has to follow the host rules.
  const root = "/home/me/repo"
  const from = joinPath(root, "chat")
  const { convert } = makeConvert({
    root,
    session: { ...SESSION, directory: from },
    fsState: { existing: new Set([root, from, OUT]) },
  })
  const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT })
  assert.ok(planned.ok, "plan failed: " + JSON.stringify(planned))
  if (!planned.ok) return
  assert.strictEqual(planned.value.from, from)
  assert.strictEqual(planned.value.to, TO)
})

test("plan: invalid name and location keep their codes", async () => {
  const { convert } = makeConvert()
  expectCode(await convert.plan(SESSION.id, { name: "", location: OUT }), "name.empty")
  expectCode(await convert.plan(SESSION.id, { name: "demo", location: "" }), "path.notAbsolute")
})

test("plan: a missing location is path.missing, as in the move variant", async () => {
  const { convert } = makeConvert()
  expectCode(
    await convert.plan(SESSION.id, { name: "demo", location: MISSING }),
    "path.missing",
  )
})

test("plan: the copy cannot land on, in or under the source", async () => {
  const same = makeConvert()
  expectCode(
    await same.convert.plan(SESSION.id, { name: "2026-12-08-chat", location: ROOT }),
    "convert.sameFolder",
  )

  const inside = makeConvert()
  expectCode(
    await inside.convert.plan(SESSION.id, { name: "deeper", location: FROM }),
    "convert.sameFolder",
  )

  // A destination above the source would copy the chat into its own ancestor.
  const base = POSIX ? "/home/me" : "C:\\Users"
  const ancestorRoot = joinPath(joinPath(base, "someone"), "Scratch Chat")
  const ancestorFrom = joinPath(ancestorRoot, "chat")
  const ancestor = makeConvert({
    session: { ...SESSION, directory: ancestorFrom },
    root: ancestorRoot,
    fsState: { existing: new Set([ancestorRoot, ancestorFrom, base]) },
  })
  expectCode(
    await ancestor.convert.plan(SESSION.id, { name: "someone", location: base }),
    "convert.sameFolder",
  )
})

test("plan: a destination at or inside the scratch root is convert.sameFolder", async () => {
  // The root is already one project (its own .git): a folder there never becomes a new project.
  const parent = parentPath(ROOT)
  const atRoot = makeConvert({ fsState: { existing: new Set([ROOT, FROM, OUT, parent]) } })
  expectCode(
    await atRoot.convert.plan(SESSION.id, { name: "Scratch Root", location: parent }),
    "convert.sameFolder",
  )

  const inside = makeConvert()
  expectCode(
    await inside.convert.plan(SESSION.id, { name: "otro-proyecto", location: ROOT }),
    "convert.sameFolder",
  )

  assert.deepStrictEqual(atRoot.fsState.copyTree, [], "a rejected plan copied something")
  assert.deepStrictEqual(inside.fsState.copyTree, [], "a rejected plan copied something")
  assert.deepStrictEqual(atRoot.sdkState.moves, [], "a rejected plan moved the session")
  assert.deepStrictEqual(inside.sdkState.moves, [], "a rejected plan moved the session")
})

test("plan: a non-empty destination is target.exists", async () => {
  const { convert } = makeConvert({
    fsState: { existing: new Set([ROOT, FROM, OUT, TO]), nonEmpty: new Set([TO]) },
  })
  expectCode(await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT }), "target.exists")
})

test("plan: an existing empty destination is reusable", async () => {
  const { convert } = makeConvert({ fsState: { existing: new Set([ROOT, FROM, OUT, TO]) } })
  const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT })
  assert.ok(planned.ok, "plan failed: " + JSON.stringify(planned))
  if (!planned.ok) return
  assert.strictEqual(planned.value.reused, true)

  const ran = await convert.run(planned.value)
  assert.ok(ran.ok, "run failed: " + JSON.stringify(ran))
  if (!ran.ok) return
  assert.strictEqual(ran.value.directory, TO)
})

test("plan: a location that is not a directory is path.notDirectory", async () => {
  const { convert } = makeConvert({ fsState: { files: new Set([OUT]) } })
  expectCode(await convert.plan(SESSION.id, { name: "demo", location: OUT }), "path.notDirectory")
})

test("plan: success carries from, to and the session", async () => {
  const { convert } = makeConvert()
  const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT })
  assert.ok(planned.ok, "plan failed: " + JSON.stringify(planned))
  if (!planned.ok) return
  assert.strictEqual(planned.value.from, FROM)
  assert.strictEqual(planned.value.to, TO)
  assert.strictEqual(planned.value.session.id, SESSION.id)
})

test("run: copies, gits and moves the session, then verifies", async () => {
  const { convert, fsState, sdkState } = makeConvert()
  const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT })
  assert.ok(planned.ok, "plan failed: " + JSON.stringify(planned))
  if (!planned.ok) return

  const ran = await convert.run(planned.value)
  assert.ok(ran.ok, "run failed: " + JSON.stringify(ran))
  if (!ran.ok) return
  assert.strictEqual(ran.value.directory, TO)
  assert.deepStrictEqual(fsState.copyTree, [[FROM, TO]])
  assert.deepStrictEqual(fsState.gitInits, [TO])
  assert.deepStrictEqual(sdkState.moves, [{ id: SESSION.id, directory: TO }])
})

test("run: an outside destination moves the session and stops offering Convert", async () => {
  const { convert, sdkState } = makeConvert()
  const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT })
  assert.ok(planned.ok, "plan failed: " + JSON.stringify(planned))
  if (!planned.ok) return

  assert.strictEqual(canConvert(SESSION, ROOT), true, "the source should offer Convert")
  const ran = await convert.run(planned.value)
  assert.ok(ran.ok, "run failed: " + JSON.stringify(ran))
  if (!ran.ok) return

  // The server resolves and registers the destination project inside session.move
  // (SessionMove.resolveDestination); the plugin sees the linked session, and the pill condition
  // that the composer reads flips to false because the directory is no longer under the root.
  assert.deepStrictEqual(sdkState.moves, [{ id: SESSION.id, directory: TO }])
  assert.strictEqual(canConvert({ ...SESSION, directory: ran.value.directory }, ROOT), false)
})

test("run: a failed move reports move.failed and removes nothing", async () => {
  const { convert, fsState, sdkState } = makeConvert({
    sdk: { move: async () => fail("move.failed") },
  })
  const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT })
  assert.ok(planned.ok)
  if (!planned.ok) return

  expectCode(await convert.run(planned.value), "move.failed")
  // Deliberate: once the move was requested the server may already point at the copy, so it is
  // never deleted. What stays is the complete copy (copy + git), not a half-made folder.
  assert.deepStrictEqual(fsState.removed, [], "the source or the copy was removed")
  assert.ok(fsState.existing.has(TO), "the complete copy was not left in place")
  assert.deepStrictEqual(fsState.gitInits, [TO])
})

test("run: a move the server did not honor is move.failed and deletes nothing", async () => {
  const { convert, fsState } = makeConvert({ sdk: { reported: FROM } })
  const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT })
  assert.ok(planned.ok)
  if (!planned.ok) return

  expectCode(await convert.run(planned.value), "move.failed")
  assert.deepStrictEqual(fsState.removed, [])
})

test("run: a partial copy is rolled back before the move", async () => {
  const { convert, fsState, sdkState } = makeConvert({ fsState: { copyAsFile: true } })
  const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT })
  assert.ok(planned.ok)
  if (!planned.ok) return

  expectCode(await convert.run(planned.value), "copy.partial")
  assert.deepStrictEqual(fsState.removed, [TO])
  assert.deepStrictEqual(sdkState.moves, [])
})

test("run: a failed git init rolls the copy back and never moves", async () => {
  const { convert, fsState, sdkState } = makeConvert({ fsState: { gitOk: false } })
  const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT })
  assert.ok(planned.ok)
  if (!planned.ok) return

  expectCode(await convert.run(planned.value), "git.failed")
  assert.deepStrictEqual(fsState.removed, [TO])
  assert.deepStrictEqual(sdkState.moves, [])
})

test("run: a destination already inside a Git work tree is not given a nested repository", async () => {
  const { convert, fsState } = makeConvert({
    fsState: { existing: new Set([ROOT, FROM, OUT, joinPath(OUT, ".git")]) },
  })
  const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT })
  assert.ok(planned.ok, "plan failed: " + JSON.stringify(planned))
  if (!planned.ok) return

  const ran = await convert.run(planned.value)
  assert.ok(ran.ok, "run failed: " + JSON.stringify(ran))
  assert.deepStrictEqual(fsState.gitInits, [], "a nested repository was initialized")
})

test("run: a failed copy is copy.failed with nothing to roll back", async () => {
  const { convert, fsState, sdkState } = makeConvert({ fsState: { copyOk: false } })
  const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT })
  assert.ok(planned.ok)
  if (!planned.ok) return

  expectCode(await convert.run(planned.value), "copy.failed")
  assert.deepStrictEqual(fsState.removed, [])
  assert.deepStrictEqual(sdkState.moves, [])
})

test("run: a destination that appeared after plan is target.exists", async () => {
  const { convert, fsState } = makeConvert()
  const planned = await convert.plan(SESSION.id, { name: "2026-12-08-chat", location: OUT })
  assert.ok(planned.ok)
  if (!planned.ok) return

  fsState.existing.add(TO)
  fsState.nonEmpty.add(TO)
  expectCode(await convert.run(planned.value), "target.exists")
  assert.deepStrictEqual(fsState.copyTree, [])
})

test("run: an invalid plan is copy.failed", async () => {
  const { convert } = makeConvert()
  expectCode(await convert.run(null), "copy.failed")
  expectCode(await convert.run(undefined), "copy.failed")
})

test("errorField flags only the field the error is about", () => {
  assert.strictEqual(errorField("name.empty"), "name")
  assert.strictEqual(errorField("name.illegalChars"), "name")
  assert.strictEqual(errorField("target.exists"), "name")
  assert.strictEqual(errorField("path.notAbsolute"), "location")
  assert.strictEqual(errorField("path.notWritable"), "location")
  assert.strictEqual(errorField("convert.sameFolder"), "location")
  assert.strictEqual(errorField("move.failed"), null)
  assert.strictEqual(errorField("copy.partial"), null)
  assert.strictEqual(errorField(undefined), null)
})
