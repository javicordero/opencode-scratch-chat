import assert from "node:assert/strict"
import path from "node:path"
import { test } from "node:test"
import { localAppDataFor, removeTree, requireAbsolute } from "../src/main/fs.ts"

// localAppDataFor is pure: platform, environment and home are injected, so one machine can
// exercise every OS branch with that OS's own path rules.

const HOME_WIN = "C:\\Users\\me"
const HOME_POSIX = "/home/me"
const WIN_FALLBACK = path.win32.join(HOME_WIN, "AppData", "Local")

type ResolveCase = {
  name: string
  platform: NodeJS.Platform
  env: Record<string, string | undefined>
  home: string
  expected: string
}

const resolveCases: ResolveCase[] = [
  { name: "win32: LOCALAPPDATA wins", platform: "win32", env: { LOCALAPPDATA: "D:\\Data\\Local" }, home: HOME_WIN, expected: "D:\\Data\\Local" },
  { name: "win32: documented fallback without LOCALAPPDATA", platform: "win32", env: {}, home: HOME_WIN, expected: WIN_FALLBACK },
  { name: "win32: empty LOCALAPPDATA is ignored", platform: "win32", env: { LOCALAPPDATA: "" }, home: HOME_WIN, expected: WIN_FALLBACK },
  { name: "win32: whitespace LOCALAPPDATA is ignored", platform: "win32", env: { LOCALAPPDATA: "   " }, home: HOME_WIN, expected: WIN_FALLBACK },
  { name: "win32: relative LOCALAPPDATA is ignored", platform: "win32", env: { LOCALAPPDATA: "AppData\\Local" }, home: HOME_WIN, expected: WIN_FALLBACK },
  { name: "win32: drive-relative LOCALAPPDATA is ignored", platform: "win32", env: { LOCALAPPDATA: "\\AppData\\Local" }, home: HOME_WIN, expected: WIN_FALLBACK },

  { name: "darwin: Application Support", platform: "darwin", env: {}, home: HOME_POSIX, expected: "/home/me/Library/Application Support" },
  { name: "darwin: LOCALAPPDATA does not leak in", platform: "darwin", env: { LOCALAPPDATA: "C:\\Data" }, home: HOME_POSIX, expected: "/home/me/Library/Application Support" },

  { name: "linux: XDG_DATA_HOME wins", platform: "linux", env: { XDG_DATA_HOME: "/var/data" }, home: HOME_POSIX, expected: "/var/data" },
  { name: "linux: documented fallback without XDG_DATA_HOME", platform: "linux", env: {}, home: HOME_POSIX, expected: "/home/me/.local/share" },
  { name: "linux: empty XDG_DATA_HOME is ignored", platform: "linux", env: { XDG_DATA_HOME: "" }, home: HOME_POSIX, expected: "/home/me/.local/share" },
  { name: "linux: whitespace XDG_DATA_HOME is ignored", platform: "linux", env: { XDG_DATA_HOME: "  " }, home: HOME_POSIX, expected: "/home/me/.local/share" },
  { name: "linux: relative XDG_DATA_HOME is ignored", platform: "linux", env: { XDG_DATA_HOME: "data" }, home: HOME_POSIX, expected: "/home/me/.local/share" },
  { name: "other POSIX: same XDG rule", platform: "freebsd", env: {}, home: HOME_POSIX, expected: "/home/me/.local/share" },
]

test("localAppDataFor: the right root per OS", () => {
  for (const c of resolveCases) {
    assert.strictEqual(localAppDataFor(c.platform, c.env, c.home), c.expected, c.name)
  }
})

test("localAppDataFor: throws only when no home and no usable environment", () => {
  assert.throws(() => localAppDataFor("win32", {}, ""), /cannot resolve/)
  assert.throws(() => localAppDataFor("darwin", {}, ""), /cannot resolve/)
  assert.throws(() => localAppDataFor("linux", {}, ""), /cannot resolve/)
  assert.throws(() => localAppDataFor("linux", { XDG_DATA_HOME: "relative" }, ""), /cannot resolve/)
  // An absolute environment value still resolves when the home directory is unknown.
  assert.strictEqual(localAppDataFor("win32", { LOCALAPPDATA: "D:\\Data" }, ""), "D:\\Data")
  assert.strictEqual(localAppDataFor("linux", { XDG_DATA_HOME: "/var/data" }, ""), "/var/data")
})

test("requireAbsolute: platform-aware absoluteness", () => {
  if (process.platform === "win32") {
    assert.strictEqual(requireAbsolute("C:\\foo", "path"), "C:\\foo")
    assert.strictEqual(requireAbsolute("C:/foo", "path"), "C:/foo")
    assert.strictEqual(requireAbsolute("\\\\server\\share\\foo", "path"), "\\\\server\\share\\foo")
    // Drive-relative and share-less UNC paths are not absolute on Windows.
    assert.throws(() => requireAbsolute("/foo", "path"), /absolute path/)
    assert.throws(() => requireAbsolute("\\foo", "path"), /absolute path/)
    assert.throws(() => requireAbsolute("C:foo", "path"), /absolute path/)
    assert.throws(() => requireAbsolute("\\\\server", "path"), /absolute path/)
  } else {
    assert.strictEqual(requireAbsolute("/foo", "path"), "/foo")
    assert.throws(() => requireAbsolute("C:\\foo", "path"), /absolute path/)
    assert.throws(() => requireAbsolute("foo", "path"), /absolute path/)
  }
  assert.throws(() => requireAbsolute("", "path"), /non-empty/)
})

test("removeTree: refuses every spelling of a filesystem root", async () => {
  const root = path.parse(process.cwd()).root // "C:\" on Windows, "/" elsewhere
  const roots = [root, path.join(root, "Users", "..", ".."), root + "."]
  if (process.platform === "win32") {
    roots.push("C:\\", "c:\\", "C:/", "C:\\Users\\..\\..")
    // Drive-relative spellings are rejected before any delete is attempted.
    for (const target of ["/", "//", "/./", "\\Users"]) {
      await assert.rejects(removeTree(target), /absolute path/, target)
    }
  } else {
    roots.push("/", "//", "/./", "/tmp/..")
  }
  for (const target of roots) {
    await assert.rejects(removeTree(target), /filesystem root/, target)
  }
})
