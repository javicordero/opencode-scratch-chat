// The plugin's GUI entry: the default export of the `./gui-experimental` bundle. It declares the
// window state, copy and artwork the host needs before any setup runs, wires the host modules and
// flows once per window, and hands the result to the UI layer. Nothing heavy runs at module scope:
// `setup` is synchronous and every flow is created from the bridge inside it, so a window that never
// shows the plugin costs only these imports.

import { Plugin } from "@opencode/plugin/gui"
import { createConvert } from "./flows/convert.ts"
import { createProjects } from "./flows/projects.ts"
import { createWorkspaces } from "./flows/workspaces.ts"
import { createBridge } from "./host/bridge.ts"
import { createSettings, stores } from "./host/state.ts"
import { main } from "./main/main.ts"
import { en, es } from "./ui/i18n.ts"
import { registerUi } from "./ui/setup.ts"
import { icons } from "./ui/icons.ts"

export default Plugin.define({
  stores,
  i18n: { en, es },
  icons,
  // The plugin's filesystem work runs in the app's main process through the `ScratchFs` Ipc, so the
  // window half only makes sense in the desktop app. `OS` in the SDK is exactly "macos" | "windows" |
  // "linux"; the port targets Windows, and the host treats a listed OS as desktop-only.
  os: ["windows"],
  // Synchronous by contract: the host rejects a setup that returns a thenable. `ctx` is read fresh
  // inside every flow call (the bridge looks servers up per call), so nothing caches a client here.
  setup(ctx) {
    const settings = createSettings(ctx)
    const bridge = createBridge(ctx)
    const workspaces = createWorkspaces({
      fs: bridge.fs,
      settings,
      draft: bridge.draft,
      sessions: bridge.sessions,
    })
    const projects = createProjects({
      fs: bridge.fs,
      settings,
      draft: bridge.draft,
      sessions: bridge.sessions,
      clients: bridge.clients,
    })
    const convert = createConvert({
      fs: bridge.fs,
      settings,
      sessions: bridge.sessions,
      clients: bridge.clients,
    })
    registerUi(ctx, { settings, bridge, workspaces, projects, convert })
  },
  main,
})
