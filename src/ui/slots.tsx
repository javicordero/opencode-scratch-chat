// The plugin's contributions to the host's slots: the *Convert to Project* action in the
// conversation header, and the two rows it adds to the project/location menu.
//
// Every `render` below stays free of side effects: it reads the reactive getters the host passes
// (`input.session`, `input.shown`) and the plugin's own ports, and it registers the work in the
// element's event handler, so nothing runs because the host re-rendered. The gating condition is
// re-evaluated inside that `render` - `deps.sessions.current()` and `deps.settings.settings().root`
// are read there on every change - so a session that moves out of the scratch root, or starts
// working, loses the action without the slot being remounted.
//
// The slot's `session` is a reactive getter, never destructured: a cached timeline receives the
// next session through the same object, and reading the getter where it is used keeps the button
// on the routed conversation. A timeline the host keeps for another session renders too (hidden),
// so the id is compared against the routed session and the action stays off there.

import type { SetupContext, SlotMap } from "@opencode/plugin/gui"
import { Slot } from "@opencode/plugin/gui"
import { Show } from "solid-js"
import { canConvert } from "../shared/actions.ts"
import type { SessionView, SettingsPort, SessionsPort } from "../shared/types.ts"
import type { createConvert } from "../flows/convert.ts"
import type { createWorkspaces } from "../flows/workspaces.ts"
import { openConvertDialog } from "./dialogs.tsx"

/**
 * Registers the plugin's host slots.
 *
 * @param ctx - The plugin's window context: translation, keybinds, UI parts, toasts and the registry.
 * @param deps - The flows and ports the slots act through.
 */
export function registerSlots<D>(
  ctx: SetupContext<D>,
  deps: {
    workspaces: ReturnType<typeof createWorkspaces>
    convert: ReturnType<typeof createConvert>
    settings: SettingsPort
    sessions: SessionsPort
  },
): void {
  // The routed conversation as the port describes it (id, directory, busy), and only while it is the
  // one this slot is about: the host also renders the header of a cached timeline it keeps hidden.
  function convertTarget(id: string): SessionView | undefined {
    const current: SessionView | undefined = deps.sessions.current()
    if (!current || current.id !== id) return undefined
    return current
  }

  // Convert applies to a conversation folder inside the scratch root that is not working. Reading
  // both the session and the stored root here, inside `render`, is what re-evaluates the condition
  // when either of them changes.
  function canConvertNow(id: string): boolean {
    return canConvert(convertTarget(id), deps.settings.settings().root)
  }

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

  // The header of the conversation: a compact icon button, so it fits whether the title keeps its
  // full width or the header is in its compact form. The tooltip carries the label and the command's
  // keybind, and the dialog it opens owns the name, the folder and the conversion.
  ctx.add(Slot, {
    at: "session.header",
    render: (input: SlotMap["session.header"]) => (
      <Show when={canConvertNow(input.session.id)}>
        <ctx.ui.Tooltip
          value={ctx.t("command.convert.title")}
          keys={ctx.keybinds.keybind(`${ctx.id}.convert`)}
        >
          <ctx.ui.IconButton
            icon="folder-add-left"
            label={ctx.t("command.convert.title")}
            size="small"
            onClick={() => openConvertDialog(ctx, { convert: deps.convert, sessions: deps.sessions })}
          />
        </ctx.ui.Tooltip>
      </Show>
    ),
  })

  // The project/location menu: the conversation's directory can always be copied, and it can be
  // converted while Convert applies (inside the root, not working). The rows read `input.shown`
  // first, so nothing about the location is read while the menu is closed.
  ctx.add(Slot, {
    at: "session.location.menu",
    render: (input: SlotMap["session.location.menu"]) => (
      <Show when={input.shown}>
        <ctx.ui.MenuItem
          label={ctx.t("slot.location.copyPath")}
          icon="copy"
          onSelect={() => void copyDirectory(input.session.directory)}
        />
        <ctx.ui.MenuItem
          label={ctx.t("command.convert.title")}
          icon="folder-add-left"
          disabled={!canConvertNow(input.session.id)}
          onSelect={() => openConvertDialog(ctx, { convert: deps.convert, sessions: deps.sessions })}
        />
      </Show>
    ),
  })
}
