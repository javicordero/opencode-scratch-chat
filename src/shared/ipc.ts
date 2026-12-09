import { Ipc } from "@opencode/plugin/gui"
import { Schema } from "effect"

// A GUI-only plugin provides Ipcs under its own id: main accepts only `<pluginId>` or `<pluginId>.<name>`
// (packages/desktop/src/main/plugin/host.ts:750), and that id is the package name from package.json,
// "opencode-scratch-chat", since a plugin with no server half has no server id.
export const ScratchFs = Ipc.define({
  id: "opencode-scratch-chat.fs",
  methods: {
    localAppData: { output: Schema.String },
    exists: { input: Schema.Struct({ path: Schema.String }), output: Schema.Boolean },
    isDirectory: { input: Schema.Struct({ path: Schema.String }), output: Schema.Boolean },
    mkdirs: { input: Schema.Struct({ path: Schema.String }), output: Schema.Boolean },
    copyTree: { input: Schema.Struct({ from: Schema.String, to: Schema.String }), output: Schema.Boolean },
    removeTree: { input: Schema.Struct({ path: Schema.String }), output: Schema.Boolean },
    gitInit: { input: Schema.Struct({ path: Schema.String }), output: Schema.Boolean },
  },
})
