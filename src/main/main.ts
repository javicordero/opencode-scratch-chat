// Main-process entry of the plugin: provides the filesystem Ipc that the window calls with
// `ctx.main(scratchFs(ctx.id))`. The heavy lifting lives in `fs.ts` and `git.ts`; this file only
// adapts the Ipc inputs to them. A throw here rejects the window's call with this message.

import type { MainContext } from "@opencode/plugin/gui/main"
import { scratchFs } from "../shared/ipc.ts"
import { copyTree, exists, isDirectory, localAppData, mkdirs, removeTree, removeTreeChecked } from "./fs.ts"
import { gitInit } from "./git.ts"

/**
 * Registers the filesystem Ipc for the plugin's windows.
 *
 * @param ctx - The plugin's main-process context.
 */
export function main(ctx: MainContext): void {
  // Same derivation as the window's bridge: the host's id for this plugin instance.
  ctx.provide(scratchFs(ctx.id), {
    localAppData: () => localAppData(),
    exists: (input) => exists(input.path),
    isDirectory: (input) => isDirectory(input.path),
    mkdirs: (input) => mkdirs(input.path),
    copyTree: (input) => copyTree(input.from, input.to),
    removeTree: (input) => removeTree(input.path),
    removeTreeChecked: (input) => removeTreeChecked(input.path, input.root),
    gitInit: (input) => gitInit(input.path),
  })
}
