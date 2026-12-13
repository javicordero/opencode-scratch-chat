import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { test } from "node:test"

// Invariants of the published plugin manifest and of the two files the host reads by convention.
// These tests read the repository as text: they cannot prove runtime behaviour (for example that
// nothing async runs at module scope), only that the documented shape has not drifted. See the
// note on the gui.tsx module-scope check below for the exact limits of the textual scan.

const repoRoot = resolve(import.meta.dirname, "..")

function read(relative: string): string {
  return readFileSync(join(repoRoot, relative), "utf8")
}

interface PackageManifest {
  name?: unknown
  version?: unknown
  private?: unknown
  type?: unknown
  main?: unknown
  bin?: unknown
  exports?: Record<string, unknown>
  files?: unknown
  engines?: Record<string, unknown>
}

const pkg = JSON.parse(read("package.json")) as PackageManifest

const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/

// --- package.json ----------------------------------------------------------

test("package.json: identity, module type and publishability", () => {
  assert.strictEqual(pkg.name, "opencode-scratch-chat")
  assert.match(String(pkg.version), SEMVER)
  assert.notStrictEqual(pkg.private, true, "package.json must stay publishable")
  assert.strictEqual(pkg.type, "module")
})

test("package.json: exports the GUI bundle built into dist", () => {
  assert.ok(pkg.exports, "exports is missing")
  assert.strictEqual(pkg.exports["./gui-experimental"], "./dist/gui-experimental.cjs")
  assert.ok(Array.isArray(pkg.files), "files is not an array")
  assert.ok((pkg.files as unknown[]).includes("dist"), "files must include dist")
})

test("package.json: declares engines and no main/bin entry points", () => {
  assert.ok(pkg.engines && typeof pkg.engines.node === "string", "engines.node is missing")
  assert.ok(/^>=\d+/.test(String(pkg.engines.node)), "engines.node is not a minimum range")
  // A GUI-only plugin is loaded through exports alone: a main or bin field would imply a second
  // entry point the host would try to resolve.
  assert.strictEqual(pkg.main, undefined, "package.json must not declare main")
  assert.strictEqual(pkg.bin, undefined, "package.json must not declare bin")
})

// --- src/shared/ipc.ts -----------------------------------------------------

test("ipc ids are namespaced by the runtime plugin id, not the package name", () => {
  const source = read("src/shared/ipc.ts")
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")

  // The desktop host accepts only the plugin id or "<plugin id>.<name>", and Ipc.define keeps the
  // id verbatim: a relative id is not namespaced. The runtime id is ctx.id (the install's plugin
  // id), so no Ipc id may be hardcoded here.
  const literalIds = [...code.matchAll(/\bid:\s*"([^"]+)"/g)].map((match) => match[1])
  assert.deepStrictEqual(literalIds, [], "src/shared/ipc.ts hardcodes an Ipc id")
  assert.match(code, /id:\s*`\$\{pluginId\}\.fs`/, "the Ipc id is not derived as <pluginId>.fs")
  assert.ok(!code.includes(String(pkg.name)), "src/shared/ipc.ts hardcodes the npm package name")
})

// --- src/gui.tsx -----------------------------------------------------------

test("gui.tsx declares os, stores, i18n, icons, setup and main", () => {
  const source = read("src/gui.tsx")
  for (const needle of ["stores", "i18n", "icons", "setup", "main"]) {
    assert.ok(source.includes(needle), "gui.tsx does not mention " + needle)
  }
  // The plugin is portable: the window half must declare every desktop OS the SDK knows, or the
  // host refuses to load it on the others. "linux" covers any other desktop.
  const os = source.match(/\bos:\s*\[([^\]]*)\]/)
  assert.ok(os, "gui.tsx does not declare os")
  const declared = [...os[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]).sort()
  assert.deepStrictEqual(declared, ["linux", "windows"], "gui.tsx does not declare the supported desktop OS")
  assert.match(source, /\bsetup\s*\(\s*ctx\s*\)/, "gui.tsx has no setup(ctx) entry")
  assert.match(source, /\bmain\s*,/, "gui.tsx does not pass main to the plugin definition")
  assert.match(source, /\bstores\s*,/, "gui.tsx does not pass stores to the plugin definition")
})

test("gui.tsx keeps async work out of module scope", () => {
  const source = read("src/gui.tsx")
  // Textual check only: comments are stripped, brace matching locates the setup body, and every
  // "await" must sit inside it. This cannot see through nested functions, template literals or
  // code moved to another module, and it does not prove the host accepts the setup.
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")

  assert.doesNotMatch(code, /\bawait\s+import\b/, "gui.tsx uses a top-level await import")
  assert.doesNotMatch(code, /\basync\s+setup\b|\bsetup\s*:\s*async\b/, "setup must not be async")

  const start = code.search(/\bsetup\s*\(\s*ctx\s*\)\s*\{/)
  assert.notStrictEqual(start, -1, "setup(ctx) body not found")

  const open = code.indexOf("{", start)
  let depth = 0
  let end = -1
  for (let i = open; i < code.length; i += 1) {
    const char = code[i]
    if (char === "{") depth += 1
    else if (char === "}") {
      depth -= 1
      if (depth === 0) {
        end = i
        break
      }
    }
  }
  assert.notStrictEqual(end, -1, "setup(ctx) body is unbalanced")

  const outside = code.slice(0, open) + code.slice(end + 1)
  assert.doesNotMatch(outside, /\bawait\b/, "gui.tsx runs await outside setup")
})

// --- vite.config.ts --------------------------------------------------------

test("vite.config.ts builds the GUI with the plugin's vite helper", () => {
  const source = read("vite.config.ts")
  assert.match(source, /import\s*\{[^}]*\bgui\b[^}]*\}\s*from\s*"@opencode\/plugin\/gui\/vite"/)
  assert.match(source, /\bgui\s*\(/, "vite.config.ts does not call gui()")
})

// --- .gitignore ------------------------------------------------------------

test(".gitignore ignores dependencies, build output and the port work directory", () => {
  const lines = read(".gitignore")
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/\/$/, ""))
    .filter((line) => line.length > 0 && !line.startsWith("#"))

  for (const entry of ["node_modules", "dist", ".port-v2-work"]) {
    assert.ok(lines.includes(entry), ".gitignore does not list " + entry)
  }
})

// --- documentation and licence files --------------------------------------

test("documentation, changelog, licence and status files exist", () => {
  const required = [
    "README.md",
    "docs/ARCH.md",
    "docs/LIMITATIONS.md",
    "docs/ROADMAP.md",
    "docs/PORT-NOTES.md",
    "docs/PARITY.md",
    "docs/VALIDATION.md",
    "CHANGELOG.md",
    "LICENSE",
    "STATUS.md",
  ]
  const missing = required.filter((file) => !existsSync(join(repoRoot, file)))
  assert.deepStrictEqual(missing, [], "missing files: " + missing.join(", "))
})
