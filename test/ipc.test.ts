import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { Schema } from "effect"
import { ScratchFs } from "../src/shared/ipc.ts"

// Read the real package.json: the host only accepts `<package name>` or `<package name>.<name>`.
const packageJson = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
) as { name: string }

const EXPECTED_METHODS: readonly string[] = [
  "localAppData",
  "exists",
  "isDirectory",
  "mkdirs",
  "copyTree",
  "removeTree",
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

test("ScratchFs: ipc token whose id follows the host rule", () => {
  assert.strictEqual(ScratchFs.kind, "ipc")
  assert.strictEqual(typeof packageJson.name, "string")
  assert.ok(packageJson.name.length > 0, "package.json has no name")
  assert.ok(
    ScratchFs.id === packageJson.name || ScratchFs.id.startsWith(packageJson.name + "."),
    ScratchFs.id + " must be " + packageJson.name + " or start with " + packageJson.name + ".",
  )
  assert.strictEqual(ScratchFs.spec.id, ScratchFs.id)
})

test("ScratchFs: methods are exactly the seven fs methods", () => {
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

test("ScratchFs: exists output is a boolean", () => {
  const decodeOutput = Schema.decodeUnknownSync(codec("exists", "output"))
  assert.strictEqual(decodeOutput(true), true)
  assert.strictEqual(decodeOutput(false), false)
  assert.throws(() => decodeOutput("true"), Error)
})