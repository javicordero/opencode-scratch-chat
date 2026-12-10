import { samePath } from "../shared/paths.ts"
import { fail, ok, type Result } from "../shared/result.ts"
import type { SessionsPort, SettingsPort } from "../shared/types.ts"
import type { Convert } from "./convert.ts"
import type { Workspaces } from "./workspaces.ts"

// Convert to Project: one entry for both origins. A conversation in a scratch folder is copied
// (convert.ts); the conversation at the root itself is moved (workspaces.adopt). Both variants
// share the destination policy in destination.ts, and the dialog only ever sees this facade.

export interface ConversionDeps {
  convert: Convert
  workspaces: Workspaces
  sessions: SessionsPort
  settings: SettingsPort
}

/** What the dialog reports: where the conversation ended up and which variant ran. */
export interface ConversionOutcome {
  readonly directory: string
  readonly variant: "copy" | "move"
}

export interface Conversion {
  run(
    sessionId: string,
    input: { name: string; location: string },
  ): Promise<Result<ConversionOutcome>>
}

function carry(result: { readonly code: string; readonly detail?: string }): Result<never> {
  return result.detail === undefined ? fail(result.code) : fail(result.code, result.detail)
}

export function createConversion(deps: ConversionDeps): Conversion {
  async function run(
    sessionId: string,
    input: { name: string; location: string },
  ): Promise<Result<ConversionOutcome>> {
    const session = deps.sessions.current()
    if (!session || session.id !== sessionId) return fail("session.notFound", sessionId)

    let root: string | null = null
    try {
      root = deps.settings.settings().root
    } catch {
      root = null
    }
    if (!root) return fail("root.unavailable")

    // The origin decides the variant: the root conversation can only be moved out, a chat folder
    // is copied so it keeps its scratch history.
    if (samePath(root, session.directory)) {
      const moved = await deps.workspaces.adopt(input)
      if (!moved.ok) return carry(moved)
      return ok({ directory: moved.value.directory, variant: "move" })
    }

    const planned = await deps.convert.plan(sessionId, input)
    if (!planned.ok) return carry(planned)
    const converted = await deps.convert.run(planned.value)
    if (!converted.ok) return carry(converted)
    return ok({ directory: converted.value.directory, variant: "copy" })
  }

  return { run }
}
