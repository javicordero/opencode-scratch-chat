import { isInsideRoot, joinPath, samePath, workspaceName } from "../shared/paths.ts"
import { fail, ok, type Result } from "../shared/result.ts"
import type {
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

export interface WorkspacesDeps {
  fs: ScratchFsPort
  settings: SettingsPort
  draft: DraftPort
  sessions: SessionsPort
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

  // Resolves the root (settings or default), creates it, and guarantees a repository in it.
  // V2: the repository comes from `fs.gitInit` (main runs git); `vcs.init` is never used for
  // the root because it initializes the project directory and answers 409 inside another repo.
  async function ensureRoot(): Promise<Result<RootInfo>> {
    const current: Settings | null = safeSettings()
    let root: string | null =
      current && typeof current.root === "string" && current.root ? current.root : null

    if (!root) {
      let base = ""
      try {
        base = await fs.localAppData()
      } catch {
        base = ""
      }
      if (!base) return fail("root.unavailable")
      root = joinPath(base, ROOT_NAME)
      try {
        // Persisting is best effort; the resolved root still works for this call.
        settingsPort.update({ root })
      } catch {
        // Ignored on purpose.
      }
    }

    const existed: boolean = await safeExists(root)
    if (!(await safeMkdirs(root))) return fail("path.notWritable", root)

    const created: boolean = !existed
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

  return { ensureRoot, newScratchChat, open, list }
}
