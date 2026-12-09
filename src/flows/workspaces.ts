import {
  isInsideRoot,
  joinPath,
  samePath,
  validateDirectory,
  validateName,
  workspaceName,
} from "../shared/paths.ts"
import { fail, ok, type Result } from "../shared/result.ts"
import type {
  ClientPorts,
  DraftPort,
  ScratchFsPort,
  SessionsPort,
  SessionView,
  Settings,
  SettingsPort,
} from "../shared/types.ts"

// Scratch chat lifecycle: the workspace root and the per-conversation folders inside it.
// Every exported function returns a Result (see ARCH §4.1) and never throws.

// Name attempts before giving up on finding a free folder name.
const MAX_NAME_ATTEMPTS = 50

// The root keeps Rune's space ("Scratch Chat"); projects keep the hyphenated default.
const ROOT_NAME = "Scratch Chat"

// What Rune kept in `state.pendingDelete`: the host's own module owns the store, so the flow only
// takes the two calls it needs and the caller decides whether there is any bookkeeping at all.
export interface Bookkeeping {
  addPendingDelete(directory: string): void
  clearPendingDelete(directory: string): void
}

export interface WorkspacesDeps {
  fs: ScratchFsPort
  settings: SettingsPort
  draft: DraftPort
  sessions: SessionsPort
  // Optional so a host without session clients still builds; adopt then answers move.failed.
  // The GUI entry wires bridge.clients here.
  clients?: ClientPorts
  bookkeeping?: Bookkeeping
  now?: () => number
}

export interface WorkspaceRow {
  readonly session: SessionView
  readonly directory: string
  readonly inside: true
  readonly atRoot: boolean
}

export interface RootInfo {
  readonly root: string
  readonly created: boolean
  readonly git: boolean
}

export interface Workspaces {
  ensureRoot(): Promise<Result<RootInfo>>
  newScratchChat(input: { prompt?: string }): Promise<Result<{ directory: string }>>
  adopt(input?: string | { name?: string; location?: string }): Promise<Result<{ directory: string }>>
  remove(input: { sessionId: string; directory: string }): Promise<Result<null>>
  open(directory: string, prompt?: string): void
  list(): WorkspaceRow[]
}

function carry(result: { ok: false; code: string; detail?: string }): Result<never> {
  return result.detail === undefined ? fail(result.code) : fail(result.code, result.detail)
}

export function createWorkspaces(deps: WorkspacesDeps): Workspaces {
  const fs: ScratchFsPort = deps.fs
  const settingsPort: SettingsPort = deps.settings
  const draft: DraftPort = deps.draft
  const sessions: SessionsPort = deps.sessions
  const clients: ClientPorts | undefined = deps.clients
  const bookkeeping: Bookkeeping | undefined = deps.bookkeeping
  const now: () => number = typeof deps.now === "function" ? deps.now : () => Date.now()

  // Last root this instance resolved. Lets the synchronous entry points (open, list) work
  // before settings carry a root; settings always win when they do.
  let lastRoot: string | null = null

  function safeSettings(): Settings | null {
    try {
      const current: Settings = settingsPort.settings()
      return current && typeof current === "object" ? current : null
    } catch {
      return null
    }
  }

  function currentRoot(): string | null {
    const current: Settings | null = safeSettings()
    if (current && typeof current.root === "string" && current.root) return current.root
    return lastRoot
  }

  async function safeExists(path: string): Promise<boolean> {
    try {
      return await fs.exists(path)
    } catch {
      return false
    }
  }

  async function safeMkdirs(path: string): Promise<boolean> {
    try {
      return await fs.mkdirs(path)
    } catch {
      return false
    }
  }

  async function safeIsDirectory(path: string): Promise<boolean> {
    try {
      return await fs.isDirectory(path)
    } catch {
      return false
    }
  }

  // Best effort: a failed rollback must not replace the failure the caller already has, but it
  // must not vanish either.
  async function safeRemove(path: string): Promise<void> {
    try {
      await fs.removeTree(path)
    } catch (cause) {
      console.warn("[scratch-chat] adopt rollback failed:", path, cause)
    }
  }

  // Picks the first free "<YYYY-MM-DD>-<slug>" folder under root, probing the disk per candidate.
  async function pickDirectory(root: string, text: string): Promise<Result<string>> {
    const stamp: number = now()
    const taken: string[] = []
    for (const row of list()) taken.push(row.directory)
    for (let attempt = 0; attempt < MAX_NAME_ATTEMPTS; attempt += 1) {
      const name: string = workspaceName(stamp, text, taken)
      if (!name) return fail("name.empty")
      const candidate: string = joinPath(root, name)
      // Defensive: a name must stay a direct child of the root.
      if (!isInsideRoot(root, candidate) || samePath(root, candidate)) {
        taken.push(name)
        continue
      }
      if (!(await safeExists(candidate))) return ok(candidate)
      taken.push(name)
    }
    return fail("name.exists")
  }

  // One root check at a time: a second caller joins the run already in flight instead of racing
  // it (two git inits on the same folder, one persist overwriting the other).
  let rootInFlight: Promise<Result<RootInfo>> | null = null

  // Resolves the root (settings or default), creates it, and guarantees a repository in it.
  // V2: the repository comes from `fs.gitInit` (main runs git); `vcs.init` is never used for
  // the root because it initializes the project directory and answers 409 inside another repo.
  async function ensureRootOnce(): Promise<Result<RootInfo>> {
    const current: Settings | null = safeSettings()
    let root: string | null =
      current && typeof current.root === "string" && current.root ? current.root : null
    // Only the default root is persisted; an explicit one is the user's own value.
    const fromDefault: boolean = root === null

    if (!root) {
      let base = ""
      try {
        base = await fs.localAppData()
      } catch {
        base = ""
      }
      if (!base) return fail("root.unavailable")
      root = joinPath(base, ROOT_NAME)
    }

    const existed: boolean = await safeExists(root)
    // An explicit root may be missing too: create it like the default, so a configured path that
    // appears later starts working. A failure keeps the reason (code and path) for the caller.
    if (!(await safeMkdirs(root))) return fail("path.notWritable", root)

    const created: boolean = !existed
    // Persist the default only after the folder exists: a failed mkdir must not leave a stored root
    // that later runs trust. Best effort, as before; the resolved root still works for this call.
    if (fromDefault) {
      try {
        settingsPort.update({ root })
      } catch {
        // Ignored on purpose.
      }
    }
    // Only a root that exists is worth remembering for the synchronous entry points.
    lastRoot = root

    let git = true
    if (!(await safeExists(joinPath(root, ".git")))) {
      let inited = false
      try {
        inited = await fs.gitInit(root)
      } catch {
        inited = false
      }
      if (!inited) return fail("git.failed", root)
      git = true
    }

    return ok({ root, created, git })
  }

  function ensureRoot(): Promise<Result<RootInfo>> {
    if (rootInFlight) return rootInFlight
    const run: Promise<Result<RootInfo>> = ensureRootOnce()
    rootInFlight = run
    const clear = (): void => {
      if (rootInFlight === run) rootInFlight = null
    }
    // Both arms: a rejection must clear the slot without becoming an unhandled rejection.
    void run.then(clear, clear)
    return run
  }

  // Creates a conversation folder and opens the native draft in it. No session, no files.
  async function newScratchChat(
    input: { prompt?: string },
  ): Promise<Result<{ directory: string }>> {
    const prompt: string =
      input && typeof input.prompt === "string" ? input.prompt : ""
    const ensured = await ensureRoot()
    if (!ensured.ok) return carry(ensured)
    const root: string = ensured.value.root

    const server: string | undefined = sessions.primaryServerId()
    if (!server) return fail("server.unavailable")

    const picked = await pickDirectory(root, prompt)
    if (!picked.ok) return carry(picked)
    const directory: string = picked.value

    if (!(await safeMkdirs(directory))) return fail("path.notWritable", directory)

    try {
      draft.open({ server, directory, prompt })
    } catch {
      // The folder exists; a host refusal to open a tab must not look like a failed create.
    }
    return ok({ directory })
  }

  // Moves the current session, when it lives exactly at the root, into a folder of its own. Rune's
  // adopt: no copy, no draft. With a location the caller chose the final folder (or its parent and
  // name); an existing folder is reused untouched, and only a folder this call created is rolled
  // back after a failed move. That located path is what the UI presents as "Convert to project", so
  // it must leave the root (checked below). Without a location it keeps Rune's organizational
  // behavior: a fresh subfolder of the root, not offered as a project conversion.
  async function adopt(
    input?: string | { name?: string; location?: string },
  ): Promise<Result<{ directory: string }>> {
    const session: SessionView | undefined = sessions.current()
    if (!session || typeof session !== "object") return fail("adopted.nothing")
    if (typeof session.id !== "string" || session.id.length === 0) return fail("session.notFound")
    if (session.busy) return fail("session.busy", session.id)

    const ensured = await ensureRoot()
    if (!ensured.ok) return carry(ensured)
    const root: string = ensured.value.root

    // Only a session sitting at the root itself is adopted; anything else is convert's job.
    if (typeof session.directory !== "string" || !samePath(root, session.directory)) {
      return fail("adopted.nothing", session.directory)
    }

    const hasLocation: boolean =
      typeof input === "object" && input !== null && typeof input.location === "string"
    const name: string | undefined =
      typeof input === "string"
        ? input
        : input && typeof input.name === "string"
          ? input.name
          : undefined

    let directory: string
    // Whether this call made the folder: only then may a failed move remove it.
    let created = false
    if (hasLocation && typeof input === "object" && input !== null) {
      const location = validateDirectory(input.location)
      if (!location.ok) return carry(location)
      const valid = validateName(name)
      if (!valid.ok) return carry(valid)

      if (!(await safeExists(location.value))) return fail("path.missing", location.value)
      if (!(await safeIsDirectory(location.value))) return fail("path.notDirectory", location.value)

      directory = joinPath(location.value, valid.value)
      // This path is what the UI offers as "Convert to project": a folder at or under the
      // scratch root still belongs to the root's project (one .git at the root), so the move
      // would create no project and the pill would stay. Reject before making the folder or
      // asking the server to move the session.
      if (samePath(root, directory) || isInsideRoot(root, directory)) {
        return fail("convert.sameFolder", directory)
      }
      if (await safeExists(directory)) {
        // The user chose a folder that is already there: reuse it, never create or delete it.
        if (!(await safeIsDirectory(directory))) return fail("path.notDirectory", directory)
      } else {
        if (!(await safeMkdirs(directory))) return fail("path.notWritable", directory)
        created = true
      }
    } else if (typeof name === "string") {
      const valid = validateName(name)
      if (!valid.ok) return carry(valid)
      directory = joinPath(root, valid.value)
      // validateName already rejects separators; this keeps a name a direct child of the root.
      if (!isInsideRoot(root, directory) || samePath(root, directory)) {
        return fail("name.illegalChars", name)
      }
      if (await safeExists(directory)) return fail("name.exists", directory)
      if (!(await safeMkdirs(directory))) return fail("path.notWritable", directory)
      created = true
    } else {
      const picked = await pickDirectory(root, typeof session.title === "string" ? session.title : "")
      if (!picked.ok) return carry(picked)
      directory = picked.value
      if (!(await safeMkdirs(directory))) return fail("path.notWritable", directory)
      created = true
    }

    // A 204 from session.move is the last moment a rollback is safe: the session may already point
    // at the folder even when the answer is lost, so a failed move is the only case that removes it.
    let moved: Result<null>
    try {
      moved = clients
        ? await clients.clientFor(session.server).sessionMove(session.id, directory)
        : fail("move.failed", "no client port")
    } catch (error) {
      moved = fail("move.failed", error instanceof Error ? error.message : String(error))
    }
    if (!moved.ok) {
      if (created) await safeRemove(directory)
      const code: string =
        moved.code === "session.notFound" || moved.code === "session.busy" ? moved.code : "move.failed"
      const detail: string = moved.detail === undefined ? directory : moved.detail
      return fail(code, detail)
    }

    // Trust the server's answer, never the request we sent. The folder stays: the session may be in it.
    let reported: string | null = null
    try {
      const after = clients ? await clients.clientFor(session.server).sessionGet(session.id) : null
      if (after && after.ok) {
        reported = typeof after.value.directory === "string" ? after.value.directory : null
      } else if (after) {
        return fail("move.failed", after.code + (after.detail ? ": " + after.detail : ""))
      }
    } catch (error) {
      return fail("move.failed", error instanceof Error ? error.message : String(error))
    }
    if (!reported || !samePath(reported, directory)) {
      return fail("move.failed", "session reports " + (reported || "no directory"))
    }

    return ok({ directory })
  }

  // Deletes a conversation's session and folder. Never outside the root, never the root itself.
  // V2 has no unloadLocation: the session goes first, then the tree, and only the checked removal
  // (realpath inside the root) is allowed to touch the disk.
  async function remove(
    input: { sessionId: string; directory: string },
  ): Promise<Result<null>> {
    try {
      const sessionId: string =
        input && typeof input.sessionId === "string" ? input.sessionId : ""
      const directory: string =
        input && typeof input.directory === "string" ? input.directory : ""

      const ensured = await ensureRoot()
      if (!ensured.ok) return carry(ensured)
      const root: string = ensured.value.root

      if (
        directory.length === 0 ||
        !isInsideRoot(root, directory) ||
        samePath(root, directory)
      ) {
        return fail("path.notAbsolute")
      }

      const current: SessionView | undefined = sessions.current()
      const live: SessionView | undefined =
        current && current.id === sessionId ? current : undefined
      if (live && live.busy) return fail("session.busy", sessionId)

      const server: string | undefined = live ? live.server : sessions.primaryServerId()
      const client = clients && server ? clients.clientFor(server) : null

      if (sessionId) {
        if (!client) return fail("server.unavailable")

        // A session that is not routed here yet still reports a running turn through the client.
        if (!live) {
          try {
            const check = await client.sessionGet(sessionId)
            if (check.ok && check.value.busy) return fail("session.busy", sessionId)
          } catch {
            // A failed lookup is not proof of a live turn; the removal below decides.
          }
        }

        let removedSession: Result<null>
        try {
          removedSession = await client.sessionRemove(sessionId)
        } catch (error) {
          removedSession = fail(
            "delete.failed",
            error instanceof Error ? error.message : String(error),
          )
        }
        // A session the server no longer knows is fine: the folder is still ours to remove.
        if (!removedSession.ok && removedSession.code !== "session.notFound") {
          return fail(removedSession.code || "delete.failed", removedSession.detail)
        }
      }

      let removedFolder = false
      try {
        removedFolder = await fs.removeTreeChecked(directory, root)
      } catch {
        removedFolder = false
      }
      if (!removedFolder) {
        try {
          bookkeeping?.addPendingDelete(directory)
        } catch {
          // Bookkeeping is best effort.
        }
        return fail("delete.locked", directory)
      }

      try {
        bookkeeping?.clearPendingDelete(directory)
      } catch {
        // Bookkeeping is best effort.
      }
      return ok(null)
    } catch (error) {
      return fail("delete.failed", error instanceof Error ? error.message : String(error))
    }
  }

  // Opens a draft in an existing conversation folder. Synchronous: called from handlers.
  function open(directory: string, prompt?: string): void {
    try {
      if (typeof directory !== "string" || directory.length === 0) return
      const root: string | null = currentRoot()
      if (!root) return
      if (!isInsideRoot(root, directory) && !samePath(root, directory)) return
      const server: string | undefined = sessions.primaryServerId()
      if (!server) return
      draft.open({ server, directory, prompt: typeof prompt === "string" ? prompt : "" })
    } catch {
      // Fail soft: a refused tab is not an error the caller can act on.
    }
  }

  function folderName(directory: string): string {
    const parts: string[] = String(directory)
      .split(/[\\/]+/)
      .filter((part: string) => part.length > 0)
    return parts.length ? (parts[parts.length - 1] as string) : String(directory)
  }

  // Read of the sessions inside the root. Never throws, never touches the disk.
  function list(): WorkspaceRow[] {
    try {
      const root: string | null = currentRoot()
      if (!root) return []

      let all: readonly SessionView[] = []
      try {
        all = sessions.list() || []
      } catch {
        return []
      }

      const rows: WorkspaceRow[] = []
      for (const session of all) {
        if (!session || typeof session !== "object") continue
        const directory: string = session.directory
        if (typeof directory !== "string" || directory.length === 0) continue
        const atRoot: boolean = samePath(root, directory)
        if (!atRoot && !isInsideRoot(root, directory)) continue
        rows.push({ session, directory, inside: true, atRoot })
      }

      rows.sort((a: WorkspaceRow, b: WorkspaceRow) => {
        const fa: string = folderName(a.directory).toLowerCase()
        const fb: string = folderName(b.directory).toLowerCase()
        if (fa !== fb) return fa < fb ? -1 : 1
        const ta: string = (a.session.title || "").toLowerCase()
        const tb: string = (b.session.title || "").toLowerCase()
        if (ta !== tb) return ta < tb ? -1 : 1
        return 0
      })
      return rows
    } catch {
      return []
    }
  }

  return { ensureRoot, newScratchChat, adopt, remove, open, list }
}
