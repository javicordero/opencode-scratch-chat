// The plugin's remaining contribution to the host's slots: the "Copy path" row of the
// project/location menu.
//
// Convert used to live here too, as a button in the conversation header and as a row of that menu.
// It is now the composer pill (./composer-pill.tsx) and the palette command (`convert`), so the
// timeline header keeps its width and one visible action has one home. Copy path has no other home,
// so it stays.
//
// The `render` below stays free of side effects: it reads the reactive getter the host passes
// (`input.shown`) and registers the clipboard write in the row's event handler, so nothing runs
// because the host re-rendered.

import type { SetupContext, SlotMap } from "@opencode/plugin/gui"
import { Slot } from "@opencode/plugin/gui"
import { Show } from "solid-js"

/**
 * Registers the plugin's host slots.
 *
 * @param ctx - The plugin's window context: translation, toasts and the registry.
 */
export function registerSlots<D>(ctx: SetupContext<D>): void {
  // Copies the conversation's directory and reports the outcome. The clipboard is asynchronous, so
  // a refusal (a browser window without the permission, a missing API) is an error toast, not a
  // throw the menu would swallow.
  async function copyDirectory(directory: string): Promise<void> {
    try {
      const clipboard = typeof navigator === "undefined" ? undefined : navigator.clipboard
      if (!clipboard || typeof clipboard.writeText !== "function") {
        throw new Error("clipboard.unavailable")
      }
      await clipboard.writeText(directory)
      ctx.toast.show({
        title: ctx.t("slot.location.copyPath"),
        description: directory,
        variant: "success",
      })
    } catch {
      ctx.toast.show({
        title: ctx.t("error.unknown"),
        description: directory,
        variant: "error",
      })
    }
  }

  // The project/location menu: the conversation's directory can always be copied. The row reads
  // `input.shown` first, so nothing about the location is read while the menu is closed.
  ctx.add(Slot, {
    at: "session.location.menu",
    render: (input: SlotMap["session.location.menu"]) => (
      <Show when={input.shown}>
        <ctx.ui.MenuItem
          label={ctx.t("slot.location.copyPath")}
          icon="copy"
          onSelect={() => void copyDirectory(input.session.directory)}
        />
      </Show>
    ),
  })
}
