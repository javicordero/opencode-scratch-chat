import type { SetupContext } from "@opencode/plugin/gui"
import { Slot } from "@opencode/plugin/gui"
import { createResource, Show } from "solid-js"
import type { createProjects } from "../flows/projects.ts"
import type { Workspaces } from "../flows/workspaces.ts"
import type { SettingsPort } from "../shared/types"
import { openProjectDialog } from "./dialogs.tsx"
import { failureMessage } from "./i18n.ts"
import { CLASSES } from "./styles.ts"

// The thin strip under the window content: the two global session actions - a new scratch chat and
// a new project, the visible half of the palette commands `new` and `project` - and, when the root
// check fails, why new scratch chats cannot be created and the way to fix it.
//
// Each action does exactly what its command does: the same flow, the same toast on failure, read at
// the moment the user clicks rather than when the item was contributed. The root check is the same
// ensureRoot the flows run, so a fresh install creates the root here instead of warning, and an
// explicit root that cannot be created still warns with its code and path. The settings port is
// read inside the render, so changing the root re-runs the check.
export function registerWindowBottom<D>(
  ctx: SetupContext<D>,
  deps: {
    settings: SettingsPort
    workspaces: Workspaces
    projects: ReturnType<typeof createProjects>
  },
): void {
  // One failure shape for both actions: the action's own label as the toast title, and the Result's
  // code and detail (a path, a folder) as the description.
  function failed(title: string, code: string, detail?: string): void {
    ctx.toast.show({
      title,
      description: failureMessage((key, params) => ctx.t(key, params), code, detail),
      variant: "error",
    })
  }

  // Same action as the `new` command: a scratch folder and a draft in it. The folder opening is the
  // success; a failure is a toast, never an uncaught rejection.
  async function newScratchChat(): Promise<void> {
    try {
      const result = await deps.workspaces.newScratchChat({ prompt: "" })
      if (!result.ok) failed(ctx.t("surface.newSession"), result.code, result.detail)
    } catch {
      failed(ctx.t("surface.newSession"), "unknown")
    }
  }

  // Same action as the `project` command: the project dialog owns the name, the location and the
  // folder creation, so the item only opens it.
  function newProject(): void {
    try {
      openProjectDialog(ctx, { projects: deps.projects, settings: deps.settings })
    } catch {
      failed(ctx.t("surface.newProject"), "unknown")
    }
  }

  ctx.add(Slot, {
    at: "window.bottom",
    render: () => {
      // The source is the configured root. ensureRoot persists the default only after creating it, so the
      // first run turns null into the default and one more settled run follows; the root then stops changing.
      const [checked] = createResource(
        () => deps.settings.settings().root,
        () => deps.workspaces.ensureRoot(),
      )
      const failure = () => {
        const result = checked()
        return result && !result.ok ? result : null
      }
      const reason = (failed: { code: string; detail?: string }): string => {
        // root.unavailable is what the generic line already says; the others add their own message.
        const message = failed.code === "root.unavailable" ? "" : ctx.t("error." + failed.code)
        const detail = failed.detail ? (message ? " (" : "(") + failed.detail + ")" : ""
        return message + detail
      }
      return (
        <div class={CLASSES.statusbar}>
          <button class={CLASSES.statusbarItem} type="button" onClick={() => void newScratchChat()}>
            <ctx.ui.Icon name="prompt" size="small" />
            {ctx.t("surface.newSession")}
          </button>
          <button class={CLASSES.statusbarItem} type="button" onClick={newProject}>
            <ctx.ui.Icon name="grid-plus" size="small" />
            {ctx.t("surface.newProject")}
          </button>
          <Show when={failure()}>
            {(failed) => (
              <div class={CLASSES.statusbarWarning + " " + CLASSES.warning + " " + CLASSES.animIn}>
                <span>
                  {ctx.t("slot.warning.rootUnavailable")} {reason(failed())}
                </span>
                <ctx.ui.Button size="small" onClick={() => ctx.layout.settings("settings")}>
                  {ctx.t("command.settings.title")}
                </ctx.ui.Button>
              </div>
            )}
          </Show>
        </div>
      )
    },
  })
}
