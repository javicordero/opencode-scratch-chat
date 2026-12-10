import assert from "node:assert/strict"
import { test } from "node:test"
import {
  RESERVED_WORDS,
  isInsideRoot,
  joinPath,
  parentPath,
  samePath,
  slugify,
  validateDirectory,
  validateName,
  workspaceName,
} from "../src/shared/paths.ts"
import type { Result } from "../src/shared/result.ts"

const WIN: boolean = process.platform === "win32"
const FOLD: boolean = WIN || process.platform === "darwin"

function expectCode(result: Result<unknown>, expected: string): void {
  assert.ok(result, "no Result returned")
  assert.strictEqual(result.ok, false, "expected a failure, got " + JSON.stringify(result))
  assert.strictEqual(result.code, expected, "expected code " + expected)
}

function expectOk(result: Result<unknown>): void {
  assert.ok(result && result.ok === true, "expected ok, got " + JSON.stringify(result))
}

// --- slugify ---------------------------------------------------------------

test("slugify: spaces become single dashes", () => {
  assert.strictEqual(slugify("My Chat"), "my-chat")
  assert.strictEqual(slugify("a___b"), "a-b")
  assert.strictEqual(slugify("---x---"), "x")
})

test("slugify: strips diacritics", () => {
  assert.strictEqual(slugify("Café con leche"), "cafe-con-leche")
  assert.strictEqual(slugify("ÁÉÍÓÚ Über"), "aeiou-uber")
  assert.strictEqual(slugify("naïve façade"), "naive-facade")
})

test("slugify: drops symbols and punctuation", () => {
  assert.strictEqual(slugify("  Hello, World!!  "), "hello-world")
  assert.strictEqual(slugify("a+b=c?d"), "a-b-c-d")
  assert.strictEqual(slugify("ABC"), "abc")
})

test("slugify: empty input falls back to chat", () => {
  assert.strictEqual(slugify(""), "chat")
  assert.strictEqual(slugify("!!!"), "chat")
  assert.strictEqual(slugify(null), "chat")
  assert.strictEqual(slugify(undefined), "chat")
  assert.strictEqual(slugify("日本"), "chat")
})

test("slugify: caps at 40 chars without a trailing dash", () => {
  const long = "a".repeat(100)
  assert.strictEqual(slugify(long), "a".repeat(40))
  assert.strictEqual(slugify(long).length, 40)

  const cut = slugify("word ".repeat(20))
  assert.ok(cut.length <= 40, "length " + cut.length)
  assert.ok(!/-$/.test(cut), "trailing dash: " + cut)
  assert.ok(!/^-/.test(cut), "leading dash: " + cut)
})

// --- workspaceName ---------------------------------------------------------

test("workspaceName: date, dash, slug", () => {
  const ms = new Date(2026, 11, 8, 15, 30, 0).getTime()
  assert.strictEqual(workspaceName(ms, "My Chat", []), "2026-12-08-my-chat")
})

test("workspaceName: empty title becomes chat", () => {
  const ms = new Date(2026, 11, 9, 1, 0, 0).getTime()
  assert.strictEqual(workspaceName(ms, "", []), "2026-12-09-chat")
  assert.strictEqual(workspaceName(ms, "   ", []), "2026-12-09-chat")
})

test("workspaceName: suffixes on collision, case-insensitive", () => {
  const ms = new Date(2026, 11, 8, 12, 0, 0).getTime()
  assert.strictEqual(workspaceName(ms, "My Chat", ["2026-12-08-my-chat"]), "2026-12-08-my-chat-2")
  assert.strictEqual(workspaceName(ms, "My Chat", ["2026-12-08-MY-CHAT"]), "2026-12-08-my-chat-2")
  assert.strictEqual(
    workspaceName(ms, "My Chat", ["2026-12-08-my-chat", "2026-12-08-my-chat-2"]),
    "2026-12-08-my-chat-3",
  )
  assert.strictEqual(workspaceName(ms, "My Chat", null), "2026-12-08-my-chat")
})

test("workspaceName: collision picks -2 and then -3", () => {
  const ms = new Date(2026, 11, 8, 12, 0, 0).getTime()
  assert.strictEqual(workspaceName(ms, "My Chat", ["2026-12-08-my-chat"]), "2026-12-08-my-chat-2")
  assert.strictEqual(
    workspaceName(ms, "My Chat", ["C:/data/2026-12-08-my-chat", "C:/data/2026-12-08-my-chat-2"]),
    "2026-12-08-my-chat-3",
  )
})

test("workspaceName: understands folders given as full paths", () => {
  const ms = new Date(2026, 11, 8, 7, 0, 0).getTime()
  assert.strictEqual(
    workspaceName(ms, "my chat", ["C:\\Users\\me\\Scratch Chat\\2026-12-08-my-chat"]),
    "2026-12-08-my-chat-2",
  )
})

test("workspaceName: uses the local day at every hour", () => {
  for (let hour = 0; hour < 24; hour += 1) {
    const date = new Date(2026, 2, 5, hour, 30, 0)
    assert.strictEqual(workspaceName(date.getTime(), "chat", []), "2026-03-05-chat", "hour " + hour)
  }
})

test("workspaceName: zero-pads months and days", () => {
  assert.strictEqual(workspaceName(new Date(2026, 0, 31).getTime(), "", []), "2026-01-31-chat")
})

test("workspaceName: bad input still yields a dated name", () => {
  assert.ok(/^\d{4}-\d{2}-\d{2}-chat$/.test(workspaceName(NaN, null, [])), "NaN date")
  assert.ok(/^\d{4}-\d{2}-\d{2}-chat$/.test(workspaceName(undefined, null, [])), "missing date")
})

// --- isInsideRoot ----------------------------------------------------------

test("isInsideRoot: root itself is not inside", () => {
  assert.strictEqual(isInsideRoot("C:\\Root", "C:\\Root"), false)
  assert.strictEqual(isInsideRoot("C:\\Root", "C:\\Root\\"), false)
})

test("isInsideRoot: strict descendant", () => {
  assert.strictEqual(isInsideRoot("C:\\Root", "C:\\Root\\a"), true)
  assert.strictEqual(isInsideRoot("C:\\Root", "C:\\Root\\a\\b\\c"), true)
})

test("isInsideRoot: rejects a false prefix", () => {
  assert.strictEqual(isInsideRoot("C:\\Root", "C:\\Root2"), false)
  assert.strictEqual(isInsideRoot("C:\\Root", "C:\\Root2\\a"), false)
  assert.strictEqual(isInsideRoot("C:\\Root", "C:\\Other\\Root"), false)
})

test("isInsideRoot: resolves .. so it cannot escape", () => {
  assert.strictEqual(isInsideRoot("C:\\Root", "C:\\Root\\..\\Other"), false)
  assert.strictEqual(isInsideRoot("C:\\Root", "C:\\Root\\..\\Root2\\a"), false)
  assert.strictEqual(isInsideRoot("C:\\Root", "C:\\Root\\a\\..\\b"), true)
})

test("isInsideRoot: accepts either separator", () => {
  assert.strictEqual(isInsideRoot("C:\\Root", "C:/Root/a"), true)
  assert.strictEqual(isInsideRoot("C:/Root", "C:\\Root\\a"), true)
  assert.strictEqual(isInsideRoot("C:\\Root\\", "C:\\Root\\a\\"), true)
})

test("isInsideRoot: case-insensitive on win32 and darwin", () => {
  assert.strictEqual(isInsideRoot("C:\\Root", "c:\\root\\sub"), FOLD)
  assert.strictEqual(isInsideRoot("c:\\ROOT", "C:\\Root\\Sub"), FOLD)
  assert.strictEqual(isInsideRoot("C:\\Root", "c:\\root2\\sub"), false)
})

test("isInsideRoot: drive root and UNC share", () => {
  assert.strictEqual(isInsideRoot("C:\\", "C:\\a"), true)
  assert.strictEqual(isInsideRoot("C:\\", "C:\\"), false)
  assert.strictEqual(isInsideRoot("\\\\server\\share", "\\\\server\\share\\dir"), true)
  assert.strictEqual(isInsideRoot("\\\\server\\share", "\\\\server\\share2\\dir"), false)
})

test("isInsideRoot: UNC share cannot be escaped with ..", () => {
  // On Windows ".." clamps at the UNC server/share pair like at a drive root; POSIX has no UNC root.
  assert.strictEqual(isInsideRoot("\\\\server\\share", "\\\\server\\share\\..\\other"), WIN)
  assert.strictEqual(isInsideRoot("\\\\server\\share\\dir", "\\\\server\\share\\dir\\sub"), true)
  assert.strictEqual(isInsideRoot("\\\\server\\share", "\\\\SERVER\\SHARE\\dir"), FOLD)
  assert.strictEqual(isInsideRoot("\\\\server\\share", "C:\\share\\dir"), false)
})

test("isInsideRoot: other drives and bad input are outside", () => {
  assert.strictEqual(isInsideRoot("C:\\Root", "D:\\Root\\a"), false)
  assert.strictEqual(isInsideRoot("", "C:\\Root\\a"), false)
  assert.strictEqual(isInsideRoot(null, "C:\\Root\\a"), false)
  assert.strictEqual(isInsideRoot("C:\\Root", ""), false)
  assert.strictEqual(isInsideRoot("C:\\Root", "Root\\a"), false)
})

// --- samePath --------------------------------------------------------------

test("samePath: separator, case and trailing slash insensitive", () => {
  assert.strictEqual(samePath("C:\\Root\\", "C:\\Root"), true)
  assert.strictEqual(samePath("C:\\Root\\a", "C:/Root/a"), true)
  assert.strictEqual(samePath("C:\\Root\\A", "c:\\root\\a"), FOLD)
})

test("samePath: different paths and empty input", () => {
  assert.strictEqual(samePath("C:\\Root\\a", "C:\\Root\\b"), false)
  assert.strictEqual(samePath("C:\\Root", "C:\\Root2"), false)
  assert.strictEqual(samePath("", ""), false)
  assert.strictEqual(samePath(null, "C:\\Root"), false)
})

test("samePath: UNC paths compare by segments", () => {
  assert.strictEqual(samePath("\\\\server\\share", "//server/share"), true)
  assert.strictEqual(samePath("\\\\server\\share\\", "\\\\server\\share"), true)
  assert.strictEqual(samePath("\\\\server\\share", "\\\\server\\other"), false)
})

// --- parentPath ------------------------------------------------------------

test("parentPath: the containing folder, keeping the separators written", () => {
  assert.strictEqual(parentPath("C:\\Users\\me\\Downloads"), "C:\\Users\\me")
  assert.strictEqual(parentPath("C:\\Users\\me\\Downloads\\"), "C:\\Users\\me")
  assert.strictEqual(parentPath("C:/Users/me/Downloads"), "C:/Users/me")
  assert.strictEqual(parentPath("C:\\Users"), "C:\\")
})

test("parentPath: a root has no parent", () => {
  assert.strictEqual(parentPath("C:\\"), "")
  assert.strictEqual(parentPath("C:"), "")
  assert.strictEqual(parentPath("\\\\server\\share"), "")
  assert.strictEqual(parentPath("\\\\server\\share\\team"), "\\\\server\\share")
  assert.strictEqual(parentPath(""), "")
  assert.strictEqual(parentPath(null), "")
})

test("parentPath: keeps the POSIX root on POSIX", () => {
  if (WIN) {
    assert.strictEqual(parentPath("/home/user/chat"), "home/user")
    assert.strictEqual(parentPath("/home"), "")
  } else {
    assert.strictEqual(parentPath("/home/user/chat"), "/home/user")
    assert.strictEqual(parentPath("/home"), "/")
  }
  assert.strictEqual(parentPath("/"), "")
  assert.strictEqual(parentPath("/home/user/chat/"), WIN ? "home/user" : "/home/user")
})

// --- joinPath --------------------------------------------------------------

test("joinPath: separator follows the base style", () => {
  assert.strictEqual(joinPath("C:\\Root", "chat"), "C:\\Root\\chat")
  assert.strictEqual(joinPath("C:\\Root\\", "chat"), "C:\\Root\\chat")
  assert.strictEqual(joinPath("C:/Root", "chat"), "C:/Root\\chat")
  assert.strictEqual(joinPath("", "chat"), "chat")
  assert.strictEqual(joinPath("C:\\Root", "\\chat"), "C:\\Root\\chat")
  assert.strictEqual(joinPath("/home/user", "chat"), "/home/user/chat")
})

test("joinPath: UNC base keeps its share", () => {
  assert.strictEqual(joinPath("\\\\server\\share", "chat"), "\\\\server\\share\\chat")
  assert.strictEqual(joinPath("C:\\Root", ""), "C:\\Root")
  assert.strictEqual(joinPath(null, "chat"), "chat")
})

// --- validateName ----------------------------------------------------------

test("validateName: valid names keep their spaces", () => {
  const one = validateName("My Project 1")
  expectOk(one)
  assert.strictEqual(one.ok === true ? one.value : undefined, "My Project 1")
  expectOk(validateName("a".repeat(64)))
  expectOk(validateName("COM10"))
  expectOk(validateName("CONSOLE"))
  expectOk(validateName("my.con"))
})

test("validateName: empty and whitespace are name.empty", () => {
  expectCode(validateName(""), "name.empty")
  expectCode(validateName("   "), "name.empty")
  expectCode(validateName(null), "name.empty")
  expectCode(validateName(42), "name.empty")
})

test("validateName: over 64 chars is name.tooLong", () => {
  expectCode(validateName("a".repeat(65)), "name.tooLong")
})

test("validateName: every forbidden character is name.illegalChars", () => {
  const bad = ["<", ">", ":", '"', "/", "\\", "|", "?", "*", "%", "\u0001", "\n"]
  for (let i = 0; i < bad.length; i += 1) {
    expectCode(validateName("a" + bad[i] + "b"), "name.illegalChars")
  }
})

test("validateName: trailing space or dot is name.trailingDotSpace", () => {
  expectCode(validateName("name."), "name.trailingDotSpace")
  expectCode(validateName("name "), "name.trailingDotSpace")
  expectCode(validateName("."), "name.trailingDotSpace")
})

test("validateName: reserved device names with or without extension", () => {
  expectCode(validateName("CON"), "name.reservedWord")
  expectCode(validateName("con"), "name.reservedWord")
  expectCode(validateName("Aux"), "name.reservedWord")
  expectCode(validateName("NUL.txt"), "name.reservedWord")
  expectCode(validateName("COM1.log"), "name.reservedWord")
  expectCode(validateName("LPT9.tar.gz"), "name.reservedWord")
  expectCode(validateName("PRN"), "name.reservedWord")
  expectCode(validateName("CON.txt"), "name.reservedWord")
  expectCode(validateName("con."), "name.trailingDotSpace")
})

test("RESERVED_WORDS: 4 devices plus COM1-9 and LPT1-9", () => {
  assert.strictEqual(RESERVED_WORDS.length, 22)
  ;["CON", "PRN", "AUX", "NUL", "COM1", "COM9", "LPT1", "LPT9"].forEach((word) => {
    assert.ok(RESERVED_WORDS.indexOf(word) !== -1, word)
  })
})

// --- validateDirectory -----------------------------------------------------

test("validateDirectory: absolute paths of the host platform pass", () => {
  if (WIN) {
    const drive = validateDirectory("C:\\Users\\me\\Scratch Chat")
    expectOk(drive)
    assert.strictEqual(drive.ok === true ? drive.value : undefined, "C:\\Users\\me\\Scratch Chat")
    expectOk(validateDirectory("C:/Users/me/Scratch Chat"))
    expectOk(validateDirectory("\\\\server\\share\\dir"))
  } else {
    expectOk(validateDirectory("/"))
    expectOk(validateDirectory("/unix/path"))
    expectOk(validateDirectory("/Users/me/Scratch Chat"))
  }
})

test("validateDirectory: relative, drive-only and foreign-style paths fail", () => {
  expectCode(validateDirectory("relative\\path"), "path.notAbsolute")
  expectCode(validateDirectory("C:"), "path.notAbsolute")
  expectCode(validateDirectory("C:relative"), "path.notAbsolute")
  expectCode(validateDirectory("~"), "path.notAbsolute")
  expectCode(validateDirectory("\\\\server"), "path.notAbsolute")
  if (WIN) {
    expectCode(validateDirectory("/unix/path"), "path.notAbsolute")
  } else {
    expectCode(validateDirectory("C:\\Users\\me"), "path.notAbsolute")
    expectCode(validateDirectory("\\\\server\\share"), "path.notAbsolute")
  }
})

test("validateDirectory: wildcards and empty input fail", () => {
  expectCode(validateDirectory("C:\\bad*path"), "path.notAbsolute")
  expectCode(validateDirectory("C:\\bad?path"), "path.notAbsolute")
  expectCode(validateDirectory(""), "path.notAbsolute")
  expectCode(validateDirectory("   "), "path.notAbsolute")
  expectCode(validateDirectory(null), "path.notAbsolute")
})
