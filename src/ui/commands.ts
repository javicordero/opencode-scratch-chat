import { Command } from "@opencode/plugin/gui"
import type { SetupContext } from "@opencode/plugin/gui"
import type { createConvert } from "../flows/convert.ts"
import type { createProjects } from "../flows/projects.ts"
import type { createWorkspaces } from "../flows/workspaces.ts"
import type { Bridge } from "../host/bridge.ts"
import { canConvert } from "../shared/actions.ts"
import type { SettingsPort, SessionView } from "../shared/types.ts"
import { openConvertDialog, openProjectDialog } from "./dialogs.tsx"
import { KEYBINDS } from "./keybinds.ts"

// The plugin's palette commands, one per user-facing entry point: a new scratch conversation, a new
// project, converting the current scratch chat and the settings page. Each `run` reads its services
// from the bridge where it acts, so a command always targets the session routed at that moment; a
// failure becomes a toast and never an uncaught rejection. The ids are local and stable: the host
// publishes them as `${plugin}.${id}`.

/**
 * Registers the four commands in the plugin's window setup. `ctx` is the setup context the entry
 * received; `deps` are the flows and ports the commands hand to their dialogs.
 */
export function registerCommands<D>(
  ctx: SetupContext<D>,
  deps: {
    workspaces: ReturnType<typeof createWorkspaces>
    projects: ReturnType<typeof createProjects>
    convert: ReturnType<typeof createConvert>
    settings: SettingsPort
    bridge: Bridge
  },
): void {
  // Every command reports failure the same way: the command's own title, and the catalog's message
  // for the Result code the flow answered with.
  const failed = (title: string, code: string): void => {
    ctx.toast.show({ title, description: ctx.t("error." + code), variant: "error" })
  }

  // A draft opens by itself once the folder exists, so success shows nothing.
  ctx.add(Command, (): Command => ({
    id: "new",
    title: ctx.t("command.new.title"),
    description: ctx.t("command.new.description"),
    group: ctx.t("command.group"),
    bind: KEYBINDS.newChat,
    run: async () => {
      try {
        const result = await deps.workspaces.newScratchChat({ prompt: "" })
        if (!result.ok) failed(ctx.t("command.new.title"), result.code)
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
    run: () => {
      let session: SessionView | undefined
      let root: string | null = null
      try {
        session = deps.bridge.sessions.current()
        root = deps.settings.settings().root
      } catch {
        failed(ctx.t("command.convert.title"), "unknown")
        return
      }
      if (!canConvert(session, root)) {
        const blocked = blockedReason(session, root)
        ctx.toast.show({ title: ctx.t("command.convert.title"), description: ctx.t(blocked) })
        return
      }
      try {
        openConvertDialog(ctx, { convert: deps.convert, sessions: deps.bridge.sessions })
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
    bind: KEYBINDS.settings,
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