import assert from "node:assert/strict"
import { test } from "node:test"
import { GROUP_NAME, createGroup } from "../src/flows/group.ts"
import type { Bookkeeping } from "../src/host/state.ts"
import { createPathRules, type PathPlatform, type PathRules } from "../src/shared/paths.ts"
import { fail, ok, type Result } from "../src/shared/result.ts"
import type {
  ClientPorts,
  ProjectInfo,
  SessionClientPort,
  SessionsPort,
  SettingsPort,
} from "../src/shared/types.ts"

// In-memory doubles: settings, sessions, the session client and the bookkeeping store.

// The group flow compares canonical paths with the host's rules and CI runs on Windows, macOS
// and Linux, so case-folding expectations follow the host instead of assuming Windows.
function hostPlatform(): PathPlatform {
  if (process.platform === "win32") return "win32"
  if (process.platform === "darwin") return "darwin"
  return "linux"
}

const RULES: PathRules = createPathRules(hostPlatform())

const ROOT = "C:\\Users\\someone\\AppData\\Local\\Scratch-Chats"
const OTHER = "C:\\Users\\someone\\work\\demo"

function makeSettings(root: string | null): SettingsPort {
  return {
    settings: () => ({ root, location: null, initGit: true }),
    update: (): void => {},
  }
}

function makeSessions(primary: string | undefined): SessionsPort {
  return { current: () => undefined, list: () => [], primaryServerId: () => primary }
}

interface BookState {
  renamed: string[]
  marks: string[]
  throwsList: boolean
}

function makeBook(init: Partial<BookState> = {}): { bookkeeping: Bookkeeping; state: BookState } {
  const state: BookState = { renamed: [], marks: [], throwsList: false, ...init }
  const port = {
    renamedProjectIds: (): readonly string[] => {
      if (state.throwsList) throw new Error("store down")
      return state.renamed
    },
    markRenamed: (id: string): void => {
      state.marks.push(id)
      state.renamed.push(id)
    },
  }
  return { bookkeeping: port as unknown as Bookkeeping, state }
}

interface ClientState {
  projects: ProjectInfo[]
  listError?: Result<readonly ProjectInfo[]>
  listThrows: boolean
  patchError?: Result<null>
  patches: { id: string; name: string }[]
}

function makeClients(init: Partial<ClientState> = {}): { clients: ClientPorts; state: ClientState } {
  const state: ClientState = { projects: [], listThrows: false, patches: [], ...init }
  const client: SessionClientPort = {
    locationGet: async () => fail("not.used"),
    vcsInit: async () => fail("not.used"),
    sessionGet: async () => fail("not.used"),
    sessionMove: async () => fail("not.used"),
    projectList: async () => {
      if (state.listThrows) throw new Error("list exploded")
      if (state.listError) return state.listError
      return ok<readonly ProjectInfo[]>(state.projects)
    },
    projectUpdate: async (id: string, input: { name: string }) => {
      state.patches.push({ id, name: input.name })
      if (state.patchError) return state.patchError
      return ok<null>(null)
    },
  }
  return { clients: { clientFor: () => client }, state }
}

function project(overrides: Partial<ProjectInfo> = {}): ProjectInfo {
  return { id: "prj-1", canonical: ROOT, name: "AppData", ...overrides }
}

function make(
  overrides: {
    root?: string | null
    primary?: string | undefined
    projects?: ProjectInfo[]
    listError?: Result<readonly ProjectInfo[]>
    listThrows?: boolean
    patchError?: Result<null>
    renamed?: string[]
    bookThrows?: boolean
  } = {},
) {
  const clients = makeClients({
    projects: overrides.projects ?? [],
    listError: overrides.listError,
    listThrows: overrides.listThrows,
    patchError: overrides.patchError,
  })
  const book = makeBook({ renamed: overrides.renamed ?? [], throwsList: overrides.bookThrows ?? false })
  const group = createGroup({
    settings: makeSettings("root" in overrides ? (overrides.root as string | null) : ROOT),
    sessions: makeSessions("primary" in overrides ? overrides.primary : "srv-1"),
    clients: clients.clients,
    bookkeeping: book.bookkeeping,
  })
  return { group, clients: clients.state, book: book.state }
}

function expectFail(result: Result<unknown>, code: string, detail?: string): void {
  assert.strictEqual(result.ok, false, "expected a failure, got " + JSON.stringify(result))
  if (result.ok) return
  assert.strictEqual(result.code, code)
  if (detail !== undefined) assert.strictEqual(result.detail, detail)
}

test("ensureNamed: a project already carrying the group name is left alone", async () => {
  const { group, clients, book } = make({ projects: [project({ name: GROUP_NAME })] })
  const result = await group.ensureNamed()
  assert.ok(result.ok, "expected ok, got " + JSON.stringify(result))
  if (!result.ok) return
  assert.deepStrictEqual(result.value, { projectId: "prj-1", canonical: ROOT, renamed: false })
  assert.deepStrictEqual(clients.patches, [])
  assert.deepStrictEqual(book.marks, [])
})

test("ensureNamed: renames the root project once and records the id", async () => {
  const { group, clients, book } = make({ projects: [project({ name: "AppData" })] })
  const result = await group.ensureNamed()
  assert.ok(result.ok, "expected ok, got " + JSON.stringify(result))
  if (!result.ok) return
  assert.deepStrictEqual(result.value, { projectId: "prj-1", canonical: ROOT, renamed: true })
  assert.deepStrictEqual(clients.patches, [{ id: "prj-1", name: GROUP_NAME }])
  assert.deepStrictEqual(book.marks, ["prj-1"])
})

test("ensureNamed: an id recorded earlier is not renamed again, whatever its name now is", async () => {
  const { group, clients, book } = make({
    projects: [project({ name: "My own name" })],
    renamed: ["prj-1"],
  })
  const result = await group.ensureNamed()
  assert.ok(result.ok, "expected ok, got " + JSON.stringify(result))
  if (!result.ok) return
  assert.strictEqual(result.value.renamed, false)
  assert.deepStrictEqual(clients.patches, [], "a user name was overwritten")
  assert.deepStrictEqual(book.marks, [])
})

test("ensureNamed: no project for the root is root.unavailable, not an error to retry forever", async () => {
  const { group, clients } = make({ projects: [project({ id: "prj-2", canonical: OTHER })] })
  const result = await group.ensureNamed()
  expectFail(result, "root.unavailable", "no project for root yet")
  assert.deepStrictEqual(clients.patches, [])
})

test("ensureNamed: a failing project list is carried back as an http error", async () => {
  const { group, clients } = make({ listError: fail("http.error", "500") })
  const result = await group.ensureNamed()
  expectFail(result, "http.error")
  assert.deepStrictEqual(clients.patches, [])
})

test("ensureNamed: a list that throws never escapes ensureNamed", async () => {
  const { group } = make({ listThrows: true })
  const result = await group.ensureNamed()
  expectFail(result, "http.error", "list exploded")
})

test("ensureNamed: a failed rename is carried back and leaves no mark, so a retry happens", async () => {
  const { group, clients, book } = make({
    projects: [project({ name: "AppData" })],
    patchError: fail("http.error", "403"),
  })
  const result = await group.ensureNamed()
  expectFail(result, "http.error", "403")
  assert.deepStrictEqual(clients.patches, [{ id: "prj-1", name: GROUP_NAME }])
  assert.deepStrictEqual(book.marks, [], "a failed rename was recorded as done")
})

test("ensureNamed: a null root is root.unavailable before any request", async () => {
  const { group, clients } = make({ root: null })
  const result = await group.ensureNamed()
  expectFail(result, "root.unavailable")
  assert.deepStrictEqual(clients.patches, [])
})

test("ensureNamed: no primary server is server.unavailable", async () => {
  const { group } = make({ primary: undefined })
  const result = await group.ensureNamed()
  expectFail(result, "server.unavailable")
})

test("ensureNamed: the canonical comparison follows the host's case rules", async () => {
  const upper = ROOT.toUpperCase()
  const { group, clients } = make({ projects: [project({ canonical: upper, name: "AppData" })] })
  const result = await group.ensureNamed()
  if (!RULES.samePath(ROOT, upper)) {
    // Case-sensitive host (Linux): the row belongs to another project, so the root has none yet.
    expectFail(result, "root.unavailable", "no project for root yet")
    assert.deepStrictEqual(clients.patches, [])
    return
  }
  assert.ok(result.ok, "expected ok, got " + JSON.stringify(result))
  if (!result.ok) return
  assert.strictEqual(result.value.projectId, "prj-1")
  assert.strictEqual(result.value.canonical, upper, "the server's own canonical text is reported")
  assert.deepStrictEqual(clients.patches, [{ id: "prj-1", name: GROUP_NAME }])
})

test("ensureNamed: a POSIX root matches a canonical with a trailing separator", async () => {
  const root = "/tmp/scratch-chats"
  const canonical = root + "/"
  const { group, clients } = make({ root, projects: [project({ canonical, name: "AppData" })] })
  const result = await group.ensureNamed()
  assert.ok(result.ok, "expected ok, got " + JSON.stringify(result))
  if (!result.ok) return
  assert.strictEqual(result.value.projectId, "prj-1")
  assert.strictEqual(result.value.canonical, canonical)
  assert.deepStrictEqual(clients.patches, [{ id: "prj-1", name: GROUP_NAME }])
})

test("ensureNamed: a matching project row with no id is an http error, not a rename", async () => {
  const broken = { id: "", canonical: ROOT, name: "AppData" } as unknown as ProjectInfo
  const { group, clients, book } = make({ projects: [broken] })
  const result = await group.ensureNamed()
  expectFail(result, "http.error", "project row has no id")
  assert.deepStrictEqual(clients.patches, [])
  assert.deepStrictEqual(book.marks, [])
})

test("ensureNamed: a broken bookkeeping store reads as nothing renamed", async () => {
  const { group, clients } = make({ projects: [project({ name: "AppData" })], bookThrows: true })
  const result = await group.ensureNamed()
  assert.ok(result.ok, "expected ok, got " + JSON.stringify(result))
  if (!result.ok) return
  assert.strictEqual(result.value.renamed, true)
  assert.deepStrictEqual(clients.patches, [{ id: "prj-1", name: GROUP_NAME }])
})
