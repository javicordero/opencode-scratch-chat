import { Command } from "@opencode/plugin/gui"
import type { SetupContext } from "@opencode/plugin/gui"
import type { createConvert } from "../flows/convert.ts"
import type { createProjects } from "../flows/projects.ts"
import type { createWorkspaces } from "../flows/workspaces.ts"
import type { Bridge } from "../host/bridge.ts"
import { canAdopt, canConvert, canDelete } from "../shared/actions.ts"
import type { Result } from "../shared/result.ts"
import type { Settings, SettingsPort, SessionView } from "../shared/types.ts"
import { openAdoptDialog, openConvertDialog, openProjectDialog } from "./dialogs.tsx"
import { failureMessage } from "./i18n.ts"
import { KEYBINDS } from "./keybinds.ts"

// The plugin's palette commands, one per user-facing entry point: a new scratch conversation, a new
// project, converting the current scratch chat, adopting a root conversation into a folder and the
// settings page. Each `run` reads its services from the bridge where it acts, so a command always
// targets the session routed at that moment; a failure becomes a toast and never an uncaught
// rejection. The ids are local and stable: the host publishes them as `${plugin}.${id}`.

/**
 * The Remove flow: the session to delete and the folder it lives in, which the flow owns. It is not
 * part of `createWorkspaces` yet, so the registration accepts it as an optional member; once the
 * flow lands in `flows/workspaces.ts` with this shape, the intersection picks it up unchanged.
 */
interface RemoveFlow {
  remove(input: { sessionId: string; directory: string }): Promise<Result<null>>
}

/** The flows and ports the commands hand to their dialogs. */
interface CommandDeps {
  workspaces: ReturnType<typeof createWorkspaces> & Partial<RemoveFlow>
  projects: ReturnType<typeof createProjects>
  convert: ReturnType<typeof createConvert>
  settings: SettingsPort
  bridge: Bridge
}

/**
 * Registers the five commands in the plugin's window setup. `ctx` is the setup context the entry
 * received; `deps` are the flows and ports the commands hand to their dialogs.
 */
export function registerCommands<D>(ctx: SetupContext<D>, deps: CommandDeps): void {
  // Every command reports failure the same way: the command's own title, and the Result's code
  // and detail (a path, a folder) as the description.
  const failed = (title: string, code: string, detail?: string): void => {
    ctx.toast.show({
      title,
      description: failureMessage((key, params) => ctx.t(key, params), code, detail),
      variant: "error",
    })
  }

  // The routed session and the saved settings, read without ever throwing. Convert and Adopt list
  // themselves only while they can run, as Rune does; the palette asks this reactively.
  const routed = (): { session: SessionView | undefined; settings: Settings | null } => {
    try {
      return { session: deps.bridge.sessions.current(), settings: deps.settings.settings() }
    } catch {
      return { session: undefined, settings: null }
    }
  }

  // The draft opens by itself once the folder exists; the toast is what tells the user it did.
  ctx.add(Command, (): Command => ({
    id: "new",
    title: ctx.t("command.new.title"),
    description: ctx.t("command.new.description"),
    group: ctx.t("command.group"),
    bind: KEYBINDS.newChat,
    run: async () => {
      try {
        const result = await deps.workspaces.newScratchChat({ prompt: "" })
        if (!result.ok) {
          failed(ctx.t("command.new.title"), result.code, result.detail)
          return
        }
        ctx.toast.show({ title: ctx.t("toast.newChat"), description: result.value.directory })
      } catch {
        failed(ctx.t("command.new.title"), "unknown")
      }
    },
  }))

  ctx.add(Command, (): Command => ({
    id: "project",
    title: ctx.t("command.project.title"),
    description: ctx.t("command.project.description"),
    group: ctx.t("command.group"),
    bind: KEYBINDS.newProject,
    run: () => {
      try {
        openProjectDialog(ctx, { projects: deps.projects, settings: deps.settings })
      } catch {
        failed(ctx.t("command.project.title"), "unknown")
      }
    },
  }))

  ctx.add(Command, (): Command => ({
    id: "convert",
    title: ctx.t("command.convert.title"),
    description: ctx.t("command.convert.description"),
    group: ctx.t("command.group"),
    bind: KEYBINDS.convert,
    // The root itself is Adopt's case, not Convert's, and a working chat cannot be copied. Read as
    // a getter so the palette re-evaluates it as the routed session changes.
    get enabled() {
      const { session, settings } = routed()
      return canConvert(session, settings ? settings.root : null)
    },
    run: () => {
      const { session, settings } = routed()
      const root: string | null = settings ? settings.root : null
      if (!canConvert(session, root)) {
        const blocked = blockedReason(session, root)
        ctx.toast.show({ title: ctx.t("command.convert.title"), description: ctx.t(blocked) })
        return
      }
      try {
        openConvertDialog(ctx, {
          convert: deps.convert,
          sessions: deps.bridge.sessions,
          settings: deps.settings,
        })
      } catch {
        failed(ctx.t("command.convert.title"), "unknown")
      }
    },
  }))

  ctx.add(Command, (): Command => ({
    id: "adopt",
    title: ctx.t("command.adopt.title"),
    description: ctx.t("command.adopt.description"),
    group: ctx.t("command.group"),
    bind: KEYBINDS.adopt,
    // Listed only for a conversation that sits at the root itself, as Rune does; read as a getter so
    // the palette re-evaluates it as the routed session changes.
    get enabled() {
      const { session, settings } = routed()
      return canAdopt(session, settings ? settings.root : null)
    },
    run: () => {
      const { session, settings } = routed()
      const root: string | null = settings ? settings.root : null
      if (!session || !canAdopt(session, root)) {
        const blocked = adoptBlocked(session, root)
        ctx.toast.show({ title: ctx.t("command.adopt.title"), description: ctx.t(blocked) })
        return
      }
      try {
        openAdoptDialog(ctx, {
          workspaces: deps.workspaces,
          sessions: deps.bridge.sessions,
          settings: deps.settings,
        })
      } catch {
        failed(ctx.t("command.adopt.title"), "unknown")
      }
    },
  }))

  ctx.add(Command, (): Command => ({
    id: "delete",
    title: ctx.t("command.delete.title"),
    description: ctx.t("command.delete.description"),
    group: ctx.t("command.group"),
    // Only a conversation folder inside the root can go; the root itself never does. Read as a
    // getter so the palette re-evaluates it as the routed session changes.
    get enabled() {
      const { session, settings } = routed()
      return canDelete(session, settings ? settings.root : null)
    },
    // Nothing is deleted here: the flow decides what may go and how, and the confirm is the user's
    // last word before it runs.
    run: async () => {
      const { session, settings } = routed()
      const root: string | null = settings ? settings.root : null
      if (!session || !canDelete(session, root)) {
        const blocked = deleteBlocked(session, root)
        ctx.toast.show({ title: ctx.t("command.delete.title"), description: ctx.t(blocked) })
        return
      }
      const remove = deps.workspaces.remove
      if (!remove) {
        // The flow has not landed in workspaces.ts yet: report it instead of failing silently.
        failed(ctx.t("command.delete.title"), "unknown")
        return
      }
      try {
        const confirmed = await ctx.dialogs.confirm({
          title: ctx.t("command.delete.title"),
          description: ctx.t("dialog.delete.body"),
          confirm: ctx.t("common.delete"),
          cancel: ctx.t("common.cancel"),
          danger: true,
        })
        if (!confirmed) return
        const result = await remove({ sessionId: session.id, directory: session.directory })
        if (!result.ok) {
          failed(ctx.t("command.delete.title"), result.code, result.detail)
          return
        }
        ctx.toast.show({ title: ctx.t("toast.deleted"), description: session.directory })
      } catch {
        failed(ctx.t("command.delete.title"), "unknown")
      }
    },
  }))

  ctx.add(Command, (): Command => ({
    id: "settings",
    title: ctx.t("command.settings.title"),
    description: ctx.t("command.settings.description"),
    group: ctx.t("command.group"),
    run: () => {
      try {
        // The settings page another window module registers under this id.
        ctx.layout.settings("settings")
      } catch {
        failed(ctx.t("command.settings.title"), "unknown")
      }
    },
  }))
}

/**
 * Why Convert cannot run, as a catalog key: the converted part of `canConvert`, in the order the
 * user can act on. The caller has already found the command unavailable.
 */
function blockedReason(session: SessionView | undefined, root: string | null): string {
  if (!session) return "error.session.notFound"
  if (session.busy) return "error.session.busy"
  if (!root) return "error.root.unavailable"
  return "error.convert.sameFolder"
}

/**
 * Why Adopt cannot run, as a catalog key: the converted part of `canAdopt`, in the order the user
 * can act on. The caller has already found the command unavailable.
 */
function adoptBlocked(session: SessionView | undefined, root: string | null): string {
  if (!session) return "error.session.notFound"
  if (session.busy) return "error.session.busy"
  if (!root) return "error.root.unavailable"
  return "error.adopted.nothing"
}

/**
 * Why Delete cannot run, as a catalog key: the converted part of `canDelete`, in the order the user
 * can act on. The caller has already found the command unavailable.
 */
function deleteBlocked(session: SessionView | undefined, root: string | null): string {
  if (!session) return "error.session.notFound"
  if (!root) return "error.root.unavailable"
  return "error.delete.failed"
}
