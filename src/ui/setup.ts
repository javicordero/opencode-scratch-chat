import { SettingsPage, Style, type SetupContext } from "@opencode/plugin/gui"
import type { createConvert } from "../flows/convert.ts"
import type { createProjects } from "../flows/projects.ts"
import type { createWorkspaces } from "../flows/workspaces.ts"
import type { Bridge } from "../host/bridge.ts"
import type { SettingsPort } from "../shared/types.ts"
import { registerCommands } from "./commands.ts"
import { registerComposerPill } from "./composer-pill.tsx"
import { settingsPage } from "./settings.tsx"
import { registerSlots } from "./slots.tsx"
import { styles } from "./styles.ts"
import { registerWindowBottom } from "./window-bottom.tsx"

// The GUI wiring: every contribution the plugin makes to the window is registered here, in one place, so the entry
// only builds the host pieces and hands them over. No decisions live in this file; each module owns its own.
//
// `SetupContext` carries the plugin definition's declared stores and icons, so the context is generic over it: the
// entry passes its own `SetupContext<typeof definition>`, and the contributors read only the host members every
// context has.
export function registerUi<D>(
  ctx: SetupContext<D>,
  deps: {
    settings: SettingsPort
    bridge: Bridge
    workspaces: ReturnType<typeof createWorkspaces>
    projects: ReturnType<typeof createProjects>
    convert: ReturnType<typeof createConvert>
  },
): void {
  ctx.add(Style, styles)
  ctx.add(SettingsPage, settingsPage(ctx, { settings: deps.settings, fs: deps.bridge.fs }))
  registerCommands(ctx, {
    workspaces: deps.workspaces,
    projects: deps.projects,
    convert: deps.convert,
    settings: deps.settings,
    bridge: deps.bridge,
  })
  registerComposerPill(ctx, {
    convert: deps.convert,
    workspaces: deps.workspaces,
    settings: deps.settings,
    bridge: deps.bridge,
  })
  registerSlots(ctx, {
    workspaces: deps.workspaces,
    convert: deps.convert,
    settings: deps.settings,
    sessions: deps.bridge.sessions,
  })
  registerWindowBottom(ctx, {
    settings: deps.settings,
    workspaces: deps.workspaces,
    projects: deps.projects,
  })
}
