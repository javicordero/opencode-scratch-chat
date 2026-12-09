import type { SetupContext } from "@opencode/plugin/gui"
import { Slot } from "@opencode/plugin/gui"
import { Show } from "solid-js"
import type { SettingsPort } from "../shared/types"

// The full-width strip under the window content, shown only while the root folder is unset: new scratch chats
// cannot be created without one, so the strip says so once and offers the way to fix it. It reads the settings
// port inside the render, so it appears and disappears as the root is set or cleared, and touches no filesystem.
export function registerWindowBottom(ctx: SetupContext<{}>, deps: { settings: SettingsPort }): void {
  ctx.add(Slot, {
    at: "window.bottom",
    render: () => (
      <Show when={deps.settings.settings().root === null}>
        <div class="sc-row sc-warning">
          <span>{ctx.t("slot.warning.rootUnavailable")}</span>
          <ctx.ui.Button size="small" onClick={() => ctx.layout.settings("settings")}>
            {ctx.t("command.settings.title")}
          </ctx.ui.Button>
        </div>
      </Show>
    ),
  })
}
