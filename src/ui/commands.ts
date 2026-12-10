import { Command } from "@opencode/plugin/gui"
import type { SetupContext } from "@opencode/plugin/gui"
import type { createConversion } from "../flows/conversion.ts"
import type { createProjects } from "../flows/projects.ts"
import type { createWorkspaces } from "../flows/workspaces.ts"
import type { Bridge } from "../host/bridge.ts"
import { canConvert } from "../shared/actions.ts"
import type { Settings, SettingsPort, SessionView } from "../shared/types.ts"
import { openConvertDialog, openProjectDialog } from "./dialogs.tsx"
import { failureMessage } from "./i18n.ts"
import { KEYBINDS } from "./keybinds.ts"

// The plugin's palette commands, one per user-facing entry point: a new scratch conversation, a new
// project, converting the current conversation into a project and the settings page. Each `run`
// reads its services from the bridge where it acts, so a command always targets the session
// routed at that moment; a failure becomes a toast and never an uncaught rejection. The ids are
// local and stable: the host publishes them as `${plugin}.${id}`.

/** The flows and ports the commands hand to their dialogs. */
interface CommandDeps {
  workspaces: ReturnType<typeof createWorkspaces>
  projects: ReturnType<typeof createProjects>
  conversion: ReturnType<typeof createConversion>
  settings: SettingsPort
  bridge: Bridge
}

/**
 * Registers the four commands in the plugin's window setup. `ctx` is the setup context the entry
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

  // The routed session and the saved settings, read without ever throwing. Convert lists itself
  // only while it can run, as Rune does; the palette asks this reactively.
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
    // Both origins qualify (a chat folder and the root conversation itself), and a working chat
    // cannot be converted. Read as a getter so the palette re-evaluates it as the routed session
    // changes.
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
          conversion: deps.conversion,
          sessions: deps.bridge.sessions,
          settings: deps.settings,
        })
      } catch {
        failed(ctx.t("command.convert.title"), "unknown")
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
  // Neither at the root nor in a chat folder: this conversation is already a project of its own.
  return "error.adopted.nothing"
}
