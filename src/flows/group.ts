import { samePath } from "../shared/paths.ts"
import { fail, ok, type Result } from "../shared/result.ts"
import type { Bookkeeping } from "../host/state.ts"
import type { ClientPorts, ProjectInfo, SessionsPort, SettingsPort } from "../shared/types.ts"

// The project name every scratch chat group shows, and the one-time rename behind it.
// Rune renamed the root's project once and then left it alone: a project the plugin already
// renamed keeps whatever name it has now, even when that is no longer GROUP_NAME, because the
// user may have chosen it and a plugin must not take it back.

export const GROUP_NAME = "Scratch Chats"

export interface GroupDeps {
  settings: SettingsPort
  sessions: SessionsPort
  clients: ClientPorts
  bookkeeping: Bookkeeping
}

export interface GroupTarget {
  readonly projectId: string
  readonly canonical: string
  readonly renamed: boolean
}

export interface Group {
  ensureNamed(): Promise<Result<GroupTarget>>
}

function carry(result: { ok: false; code: string; detail?: string }): Result<never> {
  return result.detail === undefined ? fail(result.code) : fail(result.code, result.detail)
}

// The project row whose canonical directory is the root. Rows without a usable canonical are
// skipped rather than matched loosely: samePath already folds case on Windows.
function findRootProject(projects: readonly unknown[], root: string): ProjectInfo | null {
  for (let i = 0; i < projects.length; i += 1) {
    const project: unknown = projects[i]
    if (!project || typeof project !== "object") continue
    const row = project as { readonly canonical?: unknown }
    if (typeof row.canonical !== "string" || row.canonical.length === 0) continue
    if (samePath(row.canonical, root)) return project as ProjectInfo
  }
  return null
}

export function createGroup(deps: GroupDeps): Group {
  const settingsPort: SettingsPort = deps.settings
  const sessions: SessionsPort = deps.sessions
  const clients: ClientPorts = deps.clients
  const bookkeeping: Bookkeeping = deps.bookkeeping

  // Project ids already renamed by this plugin; a broken store reads as "none".
  function knownRenamed(): readonly string[] {
    try {
      const ids: unknown = bookkeeping.renamedProjectIds()
      if (Array.isArray(ids)) return ids.filter((id: unknown): id is string => typeof id === "string")
      if (ids && typeof ids === "object") {
        const iterable = ids as { readonly [Symbol.iterator]?: unknown }
        if (typeof iterable[Symbol.iterator] === "function") {
          return Array.from(ids as Iterable<unknown>).filter(
            (id: unknown): id is string => typeof id === "string",
          )
        }
      }
    } catch {
      // A store that cannot be read must not stop the rename: worst case is one extra PATCH.
    }
    return []
  }

  function markRenamed(projectId: string): void {
    try {
      bookkeeping.markRenamed(projectId)
    } catch {
      // Best effort: a lost mark only costs one redundant PATCH, which the next run skips.
    }
  }

  // Reads the root the workspaces flow already created; creating it is not this flow's job.
  async function ensureNamed(): Promise<Result<GroupTarget>> {
    try {
      const settings = settingsPort.settings()
      const root: string | null =
        settings && typeof settings.root === "string" && settings.root !== "" ? settings.root : null
      if (!root) return fail("root.unavailable")

      const serverId: string | undefined = sessions.primaryServerId()
      if (!serverId) return fail("server.unavailable")

      const listed = await clients.clientFor(serverId).projectList()
      if (!listed.ok) return carry(listed)

      const projects: readonly unknown[] = Array.isArray(listed.value) ? listed.value : []
      const project = findRootProject(projects, root)
      if (!project) {
        // Normal before the first session exists: the server has no row for the root yet.
        return fail("root.unavailable", "no project for root yet")
      }

      const value: GroupTarget = {
        projectId: project.id,
        canonical: project.canonical,
        renamed: false,
      }
      if (project.name === GROUP_NAME) return ok(value)
      if (knownRenamed().indexOf(project.id) !== -1) return ok(value)

      if (typeof project.id !== "string" || project.id.length === 0) {
        return fail("http.error", "project row has no id")
      }

      const patched = await clients.clientFor(serverId).projectUpdate(project.id, { name: GROUP_NAME })
      if (!patched.ok) {
        // No mark: a later attempt must be allowed to retry the rename.
        return carry(patched)
      }

      markRenamed(project.id)
      return ok({ projectId: project.id, canonical: project.canonical, renamed: true })
    } catch (error) {
      return fail("http.error", error instanceof Error ? error.message : String(error))
    }
  }

  return { ensureNamed }
}
