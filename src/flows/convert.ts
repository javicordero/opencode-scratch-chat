import { isInsideRoot, joinPath, samePath, validateDirectory, validateName } from "../shared/paths.ts"
import { fail, ok, type Result } from "../shared/result.ts"
import type {
  ClientPorts,
  ScratchFsPort,
  SessionsPort,
  SessionView,
  SettingsPort,
} from "../shared/types.ts"

// Convert to Project: copy a scratch chat into a folder of its own and move the session there.

export interface ConvertDeps {
  fs: ScratchFsPort
  settings: SettingsPort
  sessions: SessionsPort
  clients: ClientPorts
}

export interface ConvertPlan {
  readonly from: string
  readonly to: string
  readonly session: SessionView
}

export interface Convert {
  plan(sessionId: string, input: { name: string; location: string }): Promise<Result<ConvertPlan>>
  run(planned: ConvertPlan | null | undefined): Promise<Result<{ directory: string }>>
}

function carry(result: { ok: false; code: string; detail?: string }): Result<never> {
  return result.detail === undefined ? fail(result.code) : fail(result.code, result.detail)
}

export function createConvert(deps: ConvertDeps): Convert {
  const fs: ScratchFsPort = deps.fs
  const settingsPort: SettingsPort = deps.settings
  const sessions: SessionsPort = deps.sessions
  const clients: ClientPorts = deps.clients

  // Everything plan() checks, so run() can act without re-deciding anything but the race cases.
  async function plan(
    sessionId: string,
    input: { name: string; location: string },
  ): Promise<Result<ConvertPlan>> {
    // V2 has no session lookup by id in the port: the current session is the only candidate.
    const session: SessionView | undefined = sessions.current()
    if (!session || session.id !== sessionId) return fail("session.notFound", sessionId)
    if (session.busy) return fail("session.busy", sessionId)

    let root: string | null = null
    try {
      root = settingsPort.settings().root
    } catch {
      root = null
    }
    if (!root) return fail("root.unavailable")

    // Only a conversation folder can be converted; the root and anything outside it cannot.
    const from: string = session.directory
    if (!isInsideRoot(root, from)) {
      return fail("convert.sameFolder", from + " is not a scratch chat folder under " + root)
    }

    const name = validateName(input ? input.name : "")
    if (!name.ok) return carry(name)

    const location = validateDirectory(input ? input.location : "")
    if (!location.ok) return carry(location)

    if (!(await fs.exists(location.value))) return fail("path.notWritable", location.value)

    const to: string = joinPath(location.value, name.value)
    // The destination must become a project of its own. The scratch root is one project already
    // (its own .git), so a folder at or under it would resolve back to the same project: no new
    // project, and the UI would keep offering Convert. Rejected before anything is copied.
    if (samePath(root, to) || isInsideRoot(root, to)) return fail("convert.sameFolder", to)
    // A copy into itself, into a parent or into a child would recurse or overwrite.
    if (samePath(from, to) || isInsideRoot(from, to)) return fail("convert.sameFolder", to)
    if (await fs.exists(to)) return fail("target.exists", to)

    return ok({ from, to, session })
  }

  // Never destructive: the source stays. A copy made before a failure is rolled back only while
  // the session has not been asked to move; after a move the folder is never removed.
  async function run(
    planned: ConvertPlan | null | undefined,
  ): Promise<Result<{ directory: string }>> {
    if (!planned || !planned.from || !planned.to || !planned.session) {
      return fail("copy.failed", "invalid plan")
    }
    const { from, to, session } = planned

    // plan() checked this; re-checking keeps a race from merging into an existing folder.
    if (await fs.exists(to)) return fail("target.exists", to)

    if (!(await fs.copyTree(from, to))) return fail("copy.failed", to)

    if (!(await fs.isDirectory(to))) {
      // Before the move: dropping the partial copy keeps the next attempt clean.
      await fs.removeTree(to)
      return fail("copy.partial", to)
    }

    if (!(await fs.gitInit(to))) {
      await fs.removeTree(to)
      return fail("copy.partial", to)
    }

    const client = clients.clientFor(session.server)
    const moved = await client.sessionMove(session.id, to)
    if (!moved.ok) return fail("move.failed", to)

    // Trust the server's answer, never the request we sent.
    const after = await client.sessionGet(session.id)
    const directory: string | null = after.ok && after.value ? after.value.directory : null
    if (!directory || !samePath(directory, to)) return fail("move.failed", to)

    return ok({ directory: to })
  }

  return { plan, run }
}

// Which field the dialog flags for a Result code: the name field, the location field, or neither
// (an action failure such as a copy or a move must not paint either field red).
export function errorField(code: string | null | undefined): "name" | "location" | null {
  if (typeof code !== "string" || code === "") return null
  if (code === "target.exists" || code.indexOf("name.") === 0) return "name"
  if (code === "convert.sameFolder" || code.indexOf("path.") === 0) return "location"
  return null
}
