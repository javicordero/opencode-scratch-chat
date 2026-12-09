import {
  isInsideRoot,
  joinPath,
  parentPath,
  samePath,
  validateDirectory,
  validateName,
} from "../shared/paths.ts"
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
  // The real reason git could not be initialized (git's output, or the spawn error), when there
  // is one. The toast prefers it over the generic catalog copy.
  readonly warningDetail?: string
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

  // Structural, not the full Settings: this flow only reads these three, and it must keep
  // working whether or not the settings shape carries `initGit` yet.
  function safeSettings(): { root?: string | null; location?: string | null; initGit?: boolean } {
    try {
      const current = settingsPort.settings()
      return current && typeof current === "object" ? current : {}
    } catch {
      return {}
    }
  }

  // The configured root, when it is a real folder the dialog can start from. A relative or
  // wildcard path is rejected by the shared validator, and an unreadable or missing one reads as
  // absent: the dialog then falls back instead of opening on a path it cannot use.
  async function usableRoot(root: string | null | undefined): Promise<string | null> {
    if (typeof root !== "string" || root.trim() === "") return null
    const valid = validateDirectory(root)
    if (!valid.ok) return null
    try {
      return (await fs.isDirectory(valid.value)) ? valid.value : null
    } catch {
      return null
    }
  }

  // Suggested destination for new projects. The scratch root is never suggested: it is one project
  // already, so a project made at or under it would not be a project of its own. The saved choice
  // wins when it is a real folder outside the root, then the root's parent, then a default under
  // LOCALAPPDATA (dropped too if it happens to sit inside the root). The default is never
  // persisted; only the settings page writes `root` (and, in older data, `location`).
  async function defaultLocation(): Promise<string | null> {
    const current = safeSettings()
    const rootText: string = typeof current.root === "string" ? current.root.trim() : ""
    const saved: string = typeof current.location === "string" ? current.location.trim() : ""
    if (
      saved !== "" &&
      validateDirectory(saved).ok &&
      (rootText === "" || (!samePath(rootText, saved) && !isInsideRoot(rootText, saved)))
    ) {
      return saved
    }
    const root = await usableRoot(rootText)
    if (root) {
      const parent: string = parentPath(root)
      if (parent !== "") return parent
    }
    const base: string = await fs.localAppData()
    if (!base) return null
    const fallback: string = joinPath(base, DEFAULT_PARENT)
    if (rootText !== "" && (samePath(rootText, fallback) || isInsideRoot(rootText, fallback))) {
      return null
    }
    return fallback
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

  // Creates exactly one new folder under an existing parent, initializes its repository, then
  // opens the draft. Git runs locally in the folder first (no shell); the server's `vcs.init` is
  // the fallback because it also registers the project. A repository that cannot be made costs
  // the folder nothing: the project still opens and the caller says why it has no Git.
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
    let warningDetail: string | undefined
    // Off means off: no local git and no server vcs call, and no warning either (the user asked
    // for it). Anything but an explicit false keeps the default of initializing.
    if (safeSettings().initGit !== false) {
      let localDetail: string | undefined
      try {
        git = await fs.gitInit(directory)
      } catch (cause) {
        localDetail = cause instanceof Error ? cause.message : String(cause)
      }
      if (!git) {
        try {
          const vcs = await clients.clientFor(server).vcsInit(directory)
          if (vcs.ok) {
            // "already" (409: the folder already sits inside a repository) is success here.
            git = true
          } else {
            // Non-blocking: the folder and its draft are what the user asked for. The local
            // message says more (git missing, git's output) than the server's code.
            warning = "git.failed"
            warningDetail = localDetail || vcs.detail || vcs.code
          }
        } catch (cause) {
          warning = "git.failed"
          warningDetail = localDetail || (cause instanceof Error ? cause.message : undefined)
        }
      }
    }

    try {
      draft.open({ server, directory, prompt: "" })
    } catch {
      // The folder exists; a host refusal to open a tab must not look like a failed create.
    }

    if (warning === undefined) return ok({ directory, git })
    return ok(
      warningDetail === undefined
        ? { directory, git, warning }
        : { directory, git, warning, warningDetail },
    )
  }

  return { defaultLocation, checkTarget, create }
}
