import assert from "node:assert/strict"
import { test } from "node:test"
import { Schema } from "effect"
import { scratchFs } from "../src/shared/ipc.ts"

// The id the host assigns in the documented install (`"plugins": ["./plugins/local"]`, a bare
// `gui-experimental.cjs`): the desktop logs the plugin as "local". The host accepts only this id
// or `<id>.<name>` (desktop host.ts; the window runtime repeats it), and `Ipc.define` does not
// namespace a relative id, so the token id is derived from `ctx.id`.
const RUNTIME_PLUGIN_ID = "local"

// The host's ownership rule, mirrored so the test fails when the Ipc id stops matching it.
function ownedBy(id: string, plugin: string): boolean {
  return id === plugin || id.startsWith(plugin + ".")
}

// The token as the documented install derives it, shared by the schema tests below.
const ScratchFs = scratchFs(RUNTIME_PLUGIN_ID)

const EXPECTED_METHODS: readonly string[] = [
  "localAppData",
  "exists",
  "isDirectory",
  "mkdirs",
  "copyTree",
  "removeTree",
  "removeTreeChecked",
  "gitInit",
]

type AnyCodec = Parameters<typeof Schema.decodeUnknownSync>[0]

// The spec is typed by its literal keys; index it by name for the table-driven assertions.
const METHODS = ScratchFs.spec.methods as unknown as Readonly<
  Record<string, { readonly input?: unknown; readonly output?: unknown }>
>

function codec(method: string, side: "input" | "output"): AnyCodec {
  const entry = METHODS[method]
  assert.ok(entry, "missing method " + method)
  const value = side === "input" ? entry.input : entry.output
  assert.ok(value, method + " declares no " + side + " schema")
  return value as unknown as AnyCodec
}

test("scratchFs: the token id follows ctx.id under the host rule", () => {
  assert.strictEqual(ScratchFs.kind, "ipc")
  assert.ok(
    ownedBy(ScratchFs.id, RUNTIME_PLUGIN_ID),
    ScratchFs.id + " must be " + RUNTIME_PLUGIN_ID + " or start with " + RUNTIME_PLUGIN_ID + ".",
  )
  assert.strictEqual(ScratchFs.id, RUNTIME_PLUGIN_ID + ".fs")
  assert.strictEqual(ScratchFs.spec.id, ScratchFs.id)

  // The same plugin id gets the same token; another plugin id gets its own namespace. This holds
  // for a packaged install too, so the npm name is no longer part of the contract.
  assert.strictEqual(scratchFs(RUNTIME_PLUGIN_ID), ScratchFs)
  const packaged = scratchFs("opencode-scratch-chat")
  assert.notStrictEqual(packaged, ScratchFs)
  assert.strictEqual(packaged.id, "opencode-scratch-chat.fs")
  assert.ok(ownedBy(packaged.id, "opencode-scratch-chat"))
  // A relative id is not namespaced by the host: "fs" alone would be refused.
  assert.strictEqual(ownedBy("fs", RUNTIME_PLUGIN_ID), false)
})

test("ScratchFs: methods are exactly the eight fs methods", () => {
  assert.deepStrictEqual(Object.keys(ScratchFs.spec.methods).sort(), EXPECTED_METHODS.slice().sort())
  for (let i = 0; i < EXPECTED_METHODS.length; i += 1) {
    const name = EXPECTED_METHODS[i] as string
    assert.ok(name in ScratchFs.spec.methods, "missing " + name)
    assert.ok(codec(name, "output") /* every method returns something */)
  }
  // Only localAppData takes no input; the rest carry a Struct input.
  assert.strictEqual(METHODS["localAppData"]?.input, undefined)
  for (let i = 1; i < EXPECTED_METHODS.length; i += 1) {
    const name = EXPECTED_METHODS[i] as string
    assert.ok(codec(name, "input"))
  }
})

test("ScratchFs: exists rejects {} and accepts { path }", () => {
  const decodeInput = Schema.decodeUnknownSync(codec("exists", "input"))
  assert.deepStrictEqual(decodeInput({ path: "C:\\x" }), { path: "C:\\x" })
  assert.throws(() => decodeInput({}), Error, "{} has no path")
  assert.throws(() => decodeInput({ path: 42 }), Error, "path must be a string")
  assert.throws(() => decodeInput(undefined), Error, "undefined is not a Struct")
  // Decoding (not validating) tolerates extra keys, but they are stripped from the result.
  const extra = decodeInput({ path: "C:\\x", extra: true }) as Record<string, unknown>
  assert.strictEqual(extra["path"], "C:\\x")
  assert.strictEqual("extra" in extra, false, "unknown keys must not survive decoding")
})

test("ScratchFs: removeTreeChecked requires path and root", () => {
  const decodeInput = Schema.decodeUnknownSync(codec("removeTreeChecked", "input"))
  assert.deepStrictEqual(decodeInput({ path: "C:\\x", root: "C:\\" }), { path: "C:\\x", root: "C:\\" })
  assert.throws(() => decodeInput({}), Error, "{} has neither path nor root")
  assert.throws(() => decodeInput({ path: "C:\\x" }), Error, "root is required")
  assert.throws(() => decodeInput({ root: "C:\\" }), Error, "path is required")
})

test("ScratchFs: exists output is a boolean", () => {
  const decodeOutput = Schema.decodeUnknownSync(codec("exists", "output"))
  assert.strictEqual(decodeOutput(true), true)
  assert.strictEqual(decodeOutput(false), false)
  assert.throws(() => decodeOutput("true"), Error)
})