import { isConflictError, isSessionNotFoundError } from "@opencode/client"
import type { MountedSession, SessionRef, SetupContext } from "@opencode/plugin/gui"
import { scratchFs } from "../shared/ipc.ts"
import { fail, ok, type Result } from "../shared/result.ts"
import type {
  ClientPorts,
  DraftPort,
  PickPort,
  ProjectInfo,
  SessionsPort,
  SessionView,
  SettingsPort,
  ScratchFsPort,
  ToastPort,
} from "../shared/types.ts"
import { createSettings, stores } from "./state.ts"

/** The context the bridge reads: a setup context whose definition declares `stores` from ./state.ts. */
export type BridgeContext = SetupContext<{ readonly stores: typeof stores }>

export interface Bridge {
  readonly settings: SettingsPort
  readonly draft: DraftPort
  readonly sessions: SessionsPort
  readonly clients: ClientPorts
  readonly picker: PickPort
  readonly toast: ToastPort
  readonly fs: ScratchFsPort
}

export function createBridge(ctx: BridgeContext): Bridge {
  // The Ipc id must live under the runtime plugin id, and the host owns that id: derive it here.
  const fsIpc = scratchFs(ctx.id)
  return {
    settings: createSettings(ctx),
    draft: {
      open: (input) => ctx.layout.draft({ server: input.server, directory: input.directory, prompt: input.prompt }),
    },
    sessions: {
      current() {
        const session = ctx.sessions.current()
        return session ? view(session, session.directory) : undefined
      },
      list: () => ctx.sessions.list().map((session) => view(session, session.location?.directory ?? "")),
      primaryServerId() {
        const ids = ctx.servers.list()
        return ids.find((id) => ctx.servers.get(id)?.builtin) ?? ids[0]
      },
    },
    fs: {
      // The main entry runs every filesystem call. `ctx.main` is read per call: the SDK hands out the same
      // client for a token and makes it follow main across restarts, so reading it where it is used never holds a
      // client from an earlier provider. On the web the Ipc is inactive and each call rejects, which callers treat
      // as a failed filesystem operation; the rejection is propagated rather than hidden.
      localAppData: () => ctx.main(fsIpc).localAppData(),
      exists: (path) => ctx.main(fsIpc).exists({ path }),
      isDirectory: (path) => ctx.main(fsIpc).isDirectory({ path }),
      mkdirs: (path) => ctx.main(fsIpc).mkdirs({ path }),
      copyTree: (from, to) => ctx.main(fsIpc).copyTree({ from, to }),
      removeTree: (path) => ctx.main(fsIpc).removeTree({ path }),
      removeTreeChecked: (path, root) => ctx.main(fsIpc).removeTreeChecked({ path, root }),
      gitInit: (path) => ctx.main(fsIpc).gitInit({ path }),
    },
    clients: {
      clientFor: (serverId) => ({
        locationGet: (directory) => locationGet(ctx, serverId, directory),
        vcsInit: (directory) => vcsInit(ctx, serverId, directory),
        sessionGet: (sessionId) => sessionGet(ctx, serverId, sessionId),
        sessionMove: (sessionId, directory) => sessionMove(ctx, serverId, sessionId, directory),
        sessionRemove: (sessionId) => sessionRemove(ctx, serverId, sessionId),
        projectList: () => projectList(ctx, serverId),
        projectUpdate: (projectId, input) => projectUpdate(ctx, serverId, projectId, input),
      }),
    },
    picker: {
      async pickDirectory(input) {
        // `desktop` is undefined on the web, where there is no native directory picker. An empty pick is the
        // port's "the user chose nothing" answer; callers already treat it as a no-op.
        const desktop = ctx.desktop
        if (!desktop) return []
        return desktop.pick({ directory: true, title: input.title })
      },
    },
    toast: {
      show: (input) =>
        void ctx.toast.show({
          title: input.title,
          description: input.description,
          variant: input.variant === "info" ? "default" : input.variant,
        }),
    },
  }
}

// Title and busy come from the server's synced session data: `data.session.get(id)?.title` is
// `Session.Info.title` (optional), and `data.session.status(id) === "running"` is the client's live
// `session.active` projection. Neither is on the session ref itself, which carries no title.
function view(session: SessionRef | MountedSession, directory: string): SessionView {
  const data = session.server.data.session
  return {
    id: session.id,
    directory,
    title: data.get(session.id)?.title ?? "",
    server: session.server.id,
    busy: data.status(session.id) === "running",
  }
}

// Every method looks the server up on each call: the SDK hands out a fresh `client` when a server restarts or
// re-authenticates, so a cached one would go stale. An unknown id throws rather than answering a wrong server.
function client(ctx: BridgeContext, serverId: string) {
  const server = ctx.servers.get(serverId)
  if (!server) throw new Error("Unknown server: " + serverId)
  return server.client
}

// `location.get` answers `Location.PublicInfo`: `directory` is the server's canonical path for the request and
// `project.canonical` the canonical project root, the pair the app itself matches projects by.
async function locationGet(
  ctx: BridgeContext,
  serverId: string,
  directory: string,
): Promise<Result<{ project: string; canonical: string }>> {
  try {
    const info = await client(ctx, serverId).location.get({ location: { directory } })
    return ok({ project: info.project.canonical, canonical: info.directory })
  } catch (error) {
    return fail("location.failed", describe(error))
  }
}

// A 409 ConflictError means the project already has version control, which is the port's "already" answer
// (protocol `vcs.init` maps `kind === "conflict"` to ConflictError). Anything else is a real failure. The
// generated client throws declared errors as tagged objects (`_tag`, `message`), which `isConflictError` narrows.
async function vcsInit(
  ctx: BridgeContext,
  serverId: string,
  directory: string,
): Promise<Result<"initialized" | "already">> {
  try {
    await client(ctx, serverId).vcs.init({ location: { directory }, provider: "git" })
    return ok("initialized")
  } catch (error) {
    if (isConflictError(error)) return ok("already")
    return fail("git.failed", describe(error))
  }
}

// `session.get` answers `Session.Info`, whose busy mark is `time.busy` (the start of the current execution);
// there is no top-level `busy` on the wire. The state is as fresh as the read, unlike the client's live
// projection, which is why `sessions.current()` prefers `data.session.status(id)`.
async function sessionGet(
  ctx: BridgeContext,
  serverId: string,
  sessionId: string,
): Promise<Result<{ directory: string; busy: boolean }>> {
  try {
    const info = await client(ctx, serverId).session.get({ sessionID: sessionId })
    return ok({ directory: info.location.directory, busy: info.time.busy !== undefined })
  } catch (error) {
    return fail("session.failed", describe(error))
  }
}

async function sessionMove(
  ctx: BridgeContext,
  serverId: string,
  sessionId: string,
  directory: string,
): Promise<Result<null>> {
  try {
    await client(ctx, serverId).session.move({ sessionID: sessionId, directory })
    return ok(null)
  } catch (error) {
    return fail("session.move.failed", describe(error))
  }
}

// A 404 is the port's not-found answer; every other failure stays a delete failure with the server's message.
async function sessionRemove(
  ctx: BridgeContext,
  serverId: string,
  sessionId: string,
): Promise<Result<null>> {
  try {
    await client(ctx, serverId).session.remove({ sessionID: sessionId })
    return ok(null)
  } catch (error) {
    if (isSessionNotFoundError(error)) return fail("session.notFound")
    return fail("delete.failed", describe(error))
  }
}

// `project.list` answers `Project[]`; the port keeps only the id, the canonical directory and the name.
// `Project.name` is optional on the wire (the server may have none), so an unnamed project reads as "".
async function projectList(ctx: BridgeContext, serverId: string): Promise<Result<readonly ProjectInfo[]>> {
  try {
    const projects = await client(ctx, serverId).project.list()
    return ok(projects.map((project) => ({ id: project.id, canonical: project.canonical, name: project.name ?? "" })))
  } catch (error) {
    return fail("projects.failed", describe(error))
  }
}

async function projectUpdate(
  ctx: BridgeContext,
  serverId: string,
  projectId: string,
  input: { name: string },
): Promise<Result<null>> {
  try {
    await client(ctx, serverId).project.update({ projectID: projectId, name: input.name })
    return ok(null)
  } catch (error) {
    return fail("project.update.failed", describe(error))
  }
}

// Declared errors are plain tagged objects (not `Error` instances), so their `message` is read directly.
function describe(error: unknown): string {
  if (error instanceof Error) return error.message
  const message = (error as { readonly message?: unknown } | null)?.message
  if (typeof message === "string" && message !== "") return message
  const tag = (error as { readonly _tag?: unknown } | null)?._tag
  return typeof tag === "string" ? tag : String(error)
}
