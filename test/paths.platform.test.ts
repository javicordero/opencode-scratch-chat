import assert from "node:assert/strict"
import { test } from "node:test"
import { createPathRules, type PathPlatform, type PathRules } from "../src/shared/paths.ts"
import type { Result } from "../src/shared/result.ts"

// The same battery of cases runs for every platform through the factory, so no case is
// skipped depending on the machine running the tests.

const PLATFORMS: readonly PathPlatform[] = ["win32", "darwin", "linux"]

type Expected<T> = Record<PathPlatform, T>

const B: string = "\\"
const W = (path: string): string => path.replace(/\//g, B)
const U = (path: string): string => B + B + W(path)
const NFC_E: string = String.fromCharCode(0xe9)
const NFD_E: string = String.fromCharCode(0x301)

function same<T>(value: T): Expected<T> {
  return { win32: value, darwin: value, linux: value }
}

function expectCode(result: Result<unknown>, expected: string): void {
  assert.ok(result, "no Result returned")
  assert.strictEqual(result.ok, false, "expected a failure, got " + JSON.stringify(result))
  assert.strictEqual(result.code, expected, "expected code " + expected)
}

function expectOk(result: Result<unknown>): void {
  assert.ok(result && result.ok === true, "expected ok, got " + JSON.stringify(result))
}

interface DirectoryCase {
  path: unknown
  ok: Expected<boolean>
}

const DIRECTORY_CASES: readonly DirectoryCase[] = [
  { path: W("C:/Users/me"), ok: { win32: true, darwin: false, linux: false } },
  { path: "C:/Users/me", ok: { win32: true, darwin: false, linux: false } },
  { path: U("server/share/dir"), ok: { win32: true, darwin: false, linux: false } },
  { path: "//server/share", ok: same(true) },
  { path: "/unix/path", ok: { win32: false, darwin: true, linux: true } },
  { path: "/", ok: { win32: false, darwin: true, linux: true } },
  { path: "/home/me/Scratch Chat", ok: { win32: false, darwin: true, linux: true } },
  { path: W("relative/path"), ok: same(false) },
  { path: "relative/path", ok: same(false) },
  { path: "C:", ok: same(false) },
  { path: "C:relative", ok: same(false) },
  { path: "~", ok: same(false) },
  { path: "~/chat", ok: same(false) },
  { path: B + B + "server", ok: same(false) },
  { path: "", ok: same(false) },
  { path: "   ", ok: same(false) },
  { path: null, ok: same(false) },
  { path: W("C:/bad*path"), ok: same(false) },
  { path: "/bad?path", ok: same(false) },
  { path: "/bad" + String.fromCharCode(1) + "path", ok: same(false) },
]

interface ParentCase {
  path: unknown
  parent: Expected<string>
}

const PARENT_CASES: readonly ParentCase[] = [
  { path: W("C:/Users/me/Downloads"), parent: same(W("C:/Users/me")) },
  { path: W("C:/Users/me/Downloads") + B, parent: same(W("C:/Users/me")) },
  { path: "C:/Users/me/Downloads", parent: same("C:/Users/me") },
  { path: W("C:/Users"), parent: same(W("C:/")) },
  { path: W("C:/"), parent: same("") },
  { path: "C:", parent: same("") },
  { path: U("server/share"), parent: same("") },
  { path: U("server/share/team"), parent: same(U("server/share")) },
  { path: "/home/user/chat", parent: { win32: "home/user", darwin: "/home/user", linux: "/home/user" } },
  { path: "/home", parent: { win32: "", darwin: "/", linux: "/" } },
  { path: "/", parent: same("") },
  { path: "//a", parent: { win32: "", darwin: "/", linux: "/" } },
  { path: "//server/share/team", parent: { win32: "//server/share", darwin: "/server/share", linux: "/server/share" } },
  { path: "relative/path", parent: same("relative") },
  { path: "", parent: same("") },
  { path: null, parent: same("") },
]

interface InsideCase {
  root: unknown
  path: unknown
  inside: Expected<boolean>
}

const INSIDE_CASES: readonly InsideCase[] = [
  { root: W("C:/Root"), path: W("C:/Root/a"), inside: same(true) },
  { root: W("C:/Root"), path: W("C:/Root"), inside: same(false) },
  { root: W("C:/Root"), path: W("C:/Root2/a"), inside: same(false) },
  { root: W("C:/Root"), path: W("C:/Root/a/../b"), inside: same(true) },
  { root: W("C:/Root"), path: W("C:/Root/../Other"), inside: same(false) },
  { root: W("C:/Root"), path: W("C:/Root/../../../Root/x"), inside: { win32: true, darwin: false, linux: false } },
  { root: "/", path: "/etc", inside: { win32: false, darwin: true, linux: true } },
  { root: "/", path: "/", inside: same(false) },
  { root: "/", path: "/..", inside: same(false) },
  { root: "/", path: "etc", inside: same(false) },
  { root: "/", path: "//etc", inside: { win32: false, darwin: true, linux: true } },
  { root: "/home", path: "/home/user", inside: same(true) },
  { root: U("server/share"), path: U("server/share/../other"), inside: { win32: true, darwin: false, linux: false } },
  { root: "//server/share", path: "//server/share/../x", inside: { win32: true, darwin: false, linux: false } },
  { root: U("server/share"), path: U("server/share/dir"), inside: same(true) },
]

interface FoldCase {
  root: string
  path: string
  inside: Expected<boolean>
}

const FOLD_CASES: readonly FoldCase[] = [
  { root: W("C:/Root"), path: W("c:/root/sub"), inside: { win32: true, darwin: true, linux: false } },
  { root: "/Users/Me", path: "/users/me/x", inside: { win32: true, darwin: true, linux: false } },
  {
    root: "/Users/Caf" + NFC_E,
    path: "/Users/Cafe" + NFD_E + "/x",
    inside: { win32: false, darwin: true, linux: false },
  },
]

interface SameCase {
  a: string
  b: string
  same: Expected<boolean>
}

const SAME_CASES: readonly SameCase[] = [
  { a: W("C:/Root/A"), b: W("c:/root/a"), same: { win32: true, darwin: true, linux: false } },
  { a: W("C:/Root/a"), b: "C:/Root/a", same: same(true) },
  { a: "/Users/Caf" + NFC_E, b: "/users/cafe" + NFD_E, same: { win32: false, darwin: true, linux: false } },
  { a: U("server/share/sub"), b: "//server/share/sub", same: same(true) },
]

interface JoinCase {
  dir: unknown
  name: unknown
  joined: Expected<string>
}

const JOIN_CASES: readonly JoinCase[] = [
  { dir: W("C:/Root"), name: "chat", joined: same(W("C:/Root/chat")) },
  { dir: "C:/Root", name: "chat", joined: same("C:/Root" + B + "chat") },
  { dir: "C:", name: "leaf", joined: same(W("C:/leaf")) },
  { dir: U("server/share"), name: "chat", joined: same(U("server/share/chat")) },
  {
    dir: "//server/share",
    name: "chat",
    joined: { win32: "//server/share" + B + "chat", darwin: "//server/share/chat", linux: "//server/share/chat" },
  },
  { dir: "/home/user", name: "chat", joined: same("/home/user/chat") },
  { dir: "/", name: "chat", joined: same("/chat") },
  { dir: "relative", name: "chat", joined: { win32: W("relative/chat"), darwin: "relative/chat", linux: "relative/chat" } },
  { dir: "", name: "chat", joined: same("chat") },
  { dir: W("C:/Root") + B, name: B + "chat", joined: same(W("C:/Root/chat")) },
  { dir: W("C:/Root"), name: "", joined: same(W("C:/Root")) },
  { dir: null, name: "chat", joined: same("chat") },
]

for (const platform of PLATFORMS) {
  const rules: PathRules = createPathRules(platform)

  test("validateDirectory [" + platform + "]", () => {
    for (const entry of DIRECTORY_CASES) {
      const result: Result<string> = rules.validateDirectory(entry.path)
      if (entry.ok[platform]) {
        expectOk(result)
        assert.strictEqual(result.ok === true ? result.value : undefined, entry.path)
      } else {
        expectCode(result, "path.notAbsolute")
      }
    }
  })

  test("parentPath [" + platform + "]", () => {
    for (const entry of PARENT_CASES) {
      assert.strictEqual(rules.parentPath(entry.path), entry.parent[platform], JSON.stringify(entry.path))
    }
  })

  test("isInsideRoot [" + platform + "]", () => {
    for (const entry of INSIDE_CASES) {
      assert.strictEqual(
        rules.isInsideRoot(entry.root, entry.path),
        entry.inside[platform],
        JSON.stringify(entry.root) + " -> " + JSON.stringify(entry.path),
      )
    }
  })

  test("isInsideRoot case folding [" + platform + "]", () => {
    for (const entry of FOLD_CASES) {
      assert.strictEqual(
        rules.isInsideRoot(entry.root, entry.path),
        entry.inside[platform],
        JSON.stringify(entry.root) + " -> " + JSON.stringify(entry.path),
      )
    }
  })

  test("samePath case folding [" + platform + "]", () => {
    for (const entry of SAME_CASES) {
      assert.strictEqual(rules.samePath(entry.a, entry.b), entry.same[platform], entry.a + " / " + entry.b)
    }
  })

  test("joinPath [" + platform + "]", () => {
    for (const entry of JOIN_CASES) {
      assert.strictEqual(
        rules.joinPath(entry.dir, entry.name),
        entry.joined[platform],
        JSON.stringify(entry.dir) + " + " + JSON.stringify(entry.name),
      )
    }
  })
}
