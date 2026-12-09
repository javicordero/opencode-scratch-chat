import { joinPath, samePath, validateDirectory, validateName } from "../shared/paths.ts"
import { fail, ok, type Result } from "../shared/result.ts"
import type {
  ClientPorts,
  DraftPort,
  ScratchFsPort,
  SessionsPort,
  SettingsPort,
} from "../shared/types.ts"

// Start New Project: validate a target folder, create it once, always give it a repository.

// The default parent keeps no space ("Scratch-Chat-Projects"), unlike the workspace root: a
// folder the plugin proposes is easier to type and to quote.
const DEFAULT_PARENT = "Scratch-Chat-Projects"

export interface ProjectsDeps {
  fs: ScratchFsPort
  settings: SettingsPort
  draft: DraftPort
  sessions: SessionsPort
  // V2: the repository comes from the server's `vcs.init` (it also registers the project).
  clients: ClientPorts
}

export interface ProjectTarget {
  readonly directory: string
  readonly exists: boolean
}

export interface ProjectCreated {
  readonly directory: string
  readonly git: boolean
  readonly warning?: string
}

export interface Projects {
  defaultLocation(): Promise<string | null>
  checkTarget(input: { name: string; location: string }): Promise<Result<ProjectTarget>>
  create(input: { name: string; location: string }): Promise<Result<ProjectCreated>>
}

function carry(result: { ok: false; code: string; detail?: string }): Result<never> {
  return result.detail === undefined ? fail(result.code) : fail(result.code, result.detail)
}

export function createProjects(deps: ProjectsDeps): Projects {
  const fs: ScratchFsPort = deps.fs
  const settingsPort: SettingsPort = deps.settings
  const draft: DraftPort = deps.draft
  const sessions: SessionsPort = deps.sessions
  const clients: ClientPorts = deps.clients

  function safeSettings(): { location?: string | null } {
    try {
      const current = settingsPort.settings()
      return current && typeof current === "object" ? current : {}
    } catch {
      return {}
    }
  }

  // Suggested destination for new projects: the saved choice, else a default under LOCALAPPDATA.
  // The default is never persisted; only the settings page writes `location`.
  async function defaultLocation(): Promise<string | null> {
    const saved: string | null | undefined = safeSettings().location
    if (saved) return saved
    const base: string = await fs.localAppData()
    if (!base) return null
    return joinPath(base, DEFAULT_PARENT)
  }

  // The built-in default parent is created on demand: the dialog cannot enable its confirm while
  // the parent is missing, and asking the user to create %LOCALAPPDATA%\Scratch-Chat-Projects by
  // hand would defeat "one click". A location the user picked is never created here: the path is
  // compared with samePath against the default, so only that exact folder is made.
  async function ensureDefaultParent(location: string): Promise<boolean> {
    if (await fs.exists(location)) return true
    const base: string = await fs.localAppData()
    if (!base) return false
    if (!samePath(location, joinPath(base, DEFAULT_PARENT))) return false
    if (await fs.mkdirs(location)) return true
    return fs.exists(location)
  }

  // Pure validation plus the two existence facts the dialog needs: parent present, folder free.
  // A folder that already exists is not an error; the caller decides.
  async function checkTarget(
    input: { name: string; location: string },
  ): Promise<Result<ProjectTarget>> {
    const name = validateName(input ? input.name : "")
    if (!name.ok) return carry(name)

    const location = validateDirectory(input ? input.location : "")
    if (!location.ok) return carry(location)

    const directory: string = joinPath(location.value, name.value)

    if (!(await ensureDefaultParent(location.value))) {
      return fail("path.notWritable", location.value)
    }
    const exists: boolean = await fs.exists(directory)

    return ok({ directory, exists })
  }

  // Creates exactly one new folder under an existing parent, initializes its repository (the
  // server's `vcs.init`, so no shell and its vcs cache stays right), then opens the draft.
  // A repository that cannot be made costs the folder nothing: the project still opens and the
  // caller says it has no Git.
  async function create(
    input: { name: string; location: string },
  ): Promise<Result<ProjectCreated>> {
    const target = await checkTarget(input)
    if (!target.ok) return carry(target)

    const { directory, exists } = target.value
    if (exists) return fail("name.exists", directory)

    const server: string | undefined = sessions.primaryServerId()
    if (!server) return fail("server.unavailable")

    if (!(await fs.mkdirs(directory))) return fail("path.notWritable", directory)

    let git = false
    let warning: string | undefined
    try {
      const vcs = await clients.clientFor(server).vcsInit(directory)
      if (vcs.ok) {
        // "already" (409: the folder already sits inside a repository) is success here.
        git = true
      } else {
        // Non-blocking: the folder and its draft are what the user asked for. The code rides
        // back so the UI can say the project has no repository.
        warning = vcs.code || "git.failed"
      }
    } catch {
      warning = "git.failed"
    }

    try {
      draft.open({ server, directory, prompt: "" })
    } catch {
      // The folder exists; a host refusal to open a tab must not look like a failed create.
    }

    return ok(warning === undefined ? { directory, git } : { directory, git, warning })
  }

  return { defaultLocation, checkTarget, create }
}
