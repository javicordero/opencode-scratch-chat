import { ComposerPill } from "@opencode/plugin/gui"
import type { SetupContext } from "@opencode/plugin/gui"
import type { createConvert } from "../flows/convert.ts"
import type { createWorkspaces } from "../flows/workspaces.ts"
import type { Bridge } from "../host/bridge.ts"
import { isInsideRoot, samePath } from "../shared/paths.ts"
import type { SettingsPort } from "../shared/types.ts"
import { openAdoptDialog, openConvertDialog } from "./dialogs.tsx"

// The conversation action as a pill above the composer: Convert for a scratch folder, Adopt for a
// conversation that lives at the root itself. Both used to be rows and buttons in the host's slots;
// the pill replaces the visible one so the timeline header keeps its width, and the palette keeps
// the same action for keybind users.
//
// `show` runs for every mounted composer and again when what it reads changes, so the gate is read
// there: the routed session from the port, its busy mark and the stored root. A conversation outside
// the root, or one that is working, gets no pill. `run` re-reads the same state before acting.

/**
 * Registers the conversation pill.
 *
 * @param ctx - The plugin's window context: translation, dialogs, toasts and the registry.
 * @param deps - The flows and ports the pill acts through.
 */
export function registerComposerPill<D>(
  ctx: SetupContext<D>,
  deps: {
    convert: ReturnType<typeof createConvert>
    workspaces: ReturnType<typeof createWorkspaces>
    settings: SettingsPort
    bridge: Bridge
  },
): void {
  function failed(title: string, code: string): void {
    ctx.toast.show({ title, description: ctx.t("error." + code), variant: "error" })
  }

  // The convert dialog reads the routed session where it opens, so the pill only opens it.
  function convert(): void {
    try {
      openConvertDialog(ctx, {
        convert: deps.convert,
        sessions: deps.bridge.sessions,
        settings: deps.settings,
      })
    } catch {
      failed(ctx.t("pill.convert"), "unknown")
    }
  }

  // Adopt opens the folder dialog; the flow owns the checks and the move. The gate is read again
  // here: the port's session may have moved or started working since the click.
  function adopt(): void {
    const current = deps.bridge.sessions.current()
    const settings = deps.settings.settings()
    if (!current || current.busy || !samePath(settings.root, current.directory)) return

    try {
      openAdoptDialog(ctx, {
        workspaces: deps.workspaces,
        sessions: deps.bridge.sessions,
        settings: deps.settings,
      })
    } catch {
      failed(ctx.t("pill.adopt"), "unknown")
    }
  }

  ctx.add(ComposerPill, {
    id: "convert",
    order: 10,
    show: (input) => {
      // The bridge answers for the routed session; a composer the host keeps for another session
      // renders without a pill.
      const current = deps.bridge.sessions.current()
      if (!current || current.id !== input.session.id) return undefined
      if (current.busy) return undefined

      const settings = deps.settings.settings()
      const root = settings.root
      if (isInsideRoot(root, current.directory)) {
        return {
          label: ctx.t("pill.convert"),
          icon: "folder-add-left",
          title: ctx.t("session.convert"),
          run: () => convert(),
        }
      }
      if (samePath(root, current.directory)) {
        return {
          label: ctx.t("pill.adopt"),
          icon: "folder-add-left",
          title: ctx.t("session.adopt"),
          run: () => void adopt(),
        }
      }
      return undefined
    },
  })
}
