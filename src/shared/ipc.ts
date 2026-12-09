import { Ipc } from "@opencode/plugin/gui"
import { Schema } from "effect"

// The host accepts an Ipc id only when it equals the runtime plugin id or starts with
// `<pluginId>.` (packages/desktop/src/main/plugin/host.ts:750; the window runtime repeats the rule),
// and `Ipc.define` keeps the id verbatim: a relative id such as "fs" is not namespaced. The runtime
// id is `ctx.id`, exposed by `BaseContext` to both the window (`SetupContext`) and the main entry
// (`MainContext`), so both halves derive the token from the same id instead of hardcoding one.

const METHODS = {
  localAppData: { output: Schema.String },
  exists: { input: Schema.Struct({ path: Schema.String }), output: Schema.Boolean },
  isDirectory: { input: Schema.Struct({ path: Schema.String }), output: Schema.Boolean },
  mkdirs: { input: Schema.Struct({ path: Schema.String }), output: Schema.Boolean },
  copyTree: { input: Schema.Struct({ from: Schema.String, to: Schema.String }), output: Schema.Boolean },
  removeTree: { input: Schema.Struct({ path: Schema.String }), output: Schema.Boolean },
  removeTreeChecked: { input: Schema.Struct({ path: Schema.String, root: Schema.String }), output: Schema.Boolean },
  gitInit: { input: Schema.Struct({ path: Schema.String }), output: Schema.Boolean },
} as const

function define(pluginId: string) {
  return Ipc.define({ id: `${pluginId}.fs`, methods: METHODS })
}

/** The filesystem Ipc of one plugin instance: `<ctx.id>.fs`. */
export type ScratchFsIpc = ReturnType<typeof define>

const tokens = new Map<string, ScratchFsIpc>()

/**
 * The filesystem Ipc of the plugin instance `pluginId` (`ctx.id`).
 *
 * The host owns the id and compares it literally, so it cannot be a module constant: the window
 * and the main entry each pass their own `ctx.id` and meet on the bridge. Repeated calls with the
 * same id return the same token.
 *
 * @param pluginId - The running plugin's id, `ctx.id`.
 */
export function scratchFs(pluginId: string): ScratchFsIpc {
  const cached = tokens.get(pluginId)
  if (cached) return cached
  const token = define(pluginId)
  tokens.set(pluginId, token)
  return token
}
