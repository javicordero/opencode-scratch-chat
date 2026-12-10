import { ComposerPill } from "@opencode/plugin/gui"
import type { SetupContext } from "@opencode/plugin/gui"
import type { createConversion } from "../flows/conversion.ts"
import type { Bridge } from "../host/bridge.ts"
import { canConvert } from "../shared/actions.ts"
import type { SettingsPort } from "../shared/types.ts"
import { openConvertDialog } from "./dialogs.tsx"

// The conversation action as a pill above the composer: Convert, for a chat folder inside the
// scratch root and for the root conversation itself. It used to be two pills (Convert and Adopt)
// and two palette commands; the pill is the visible one, the palette keeps the same action for
// keybind users.
//
// `show` runs for every mounted composer and again when what it reads changes, so the gate is read
// there: the routed session from the port, its busy mark and the stored root. A conversation
// outside the root, or one that is working, gets no pill. `run` re-reads the same state before
// acting.

/**
 * Registers the conversation pill.
 *
 * @param ctx - The plugin's window context: translation, dialogs, toasts and the registry.
 * @param deps - The flows and ports the pill acts through.
 */
export function registerComposerPill<D>(
  ctx: SetupContext<D>,
  deps: {
    conversion: ReturnType<typeof createConversion>
    settings: SettingsPort
    bridge: Bridge
  },
): void {
  function failed(title: string, code: string): void {
    ctx.toast.show({ title, description: ctx.t("error." + code), variant: "error" })
  }

  // The dialog reads the routed session where it opens, and the facade decides whether it is
  // copied or moved, so the pill only opens it.
  function convert(): void {
    try {
      openConvertDialog(ctx, {
        conversion: deps.conversion,
        sessions: deps.bridge.sessions,
        settings: deps.settings,
      })
    } catch {
      failed(ctx.t("pill.convert"), "unknown")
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
      if (!canConvert(current, deps.settings.settings().root)) return undefined

      return {
        label: ctx.t("pill.convert"),
        icon: "folder-add-left",
        title: ctx.t("session.convert"),
        run: () => convert(),
      }
    },
  })
}
