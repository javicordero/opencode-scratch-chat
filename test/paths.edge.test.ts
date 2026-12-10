import assert from "node:assert/strict"
import { test } from "node:test"
import {
  createPathRules,
  isInsideRoot,
  joinPath,
  samePath,
  slugify,
  validateDirectory,
  validateName,
  workspaceName,
  type PathRules,
} from "../src/shared/paths.ts"
import type { Result } from "../src/shared/result.ts"

const WIN: boolean = process.platform === "win32"
const FOLD: boolean = WIN || process.platform === "darwin"
const SEP: string = WIN ? "\\" : "/"

// Cases that only make sense on one platform run through explicit rules (as in
// paths.platform.test.ts) so their expectations are the same on every host.
const WIN_RULES: PathRules = createPathRules("win32")
const POSIX_RULES: PathRules = createPathRules("linux")

function expectCode(result: Result<unknown>, expected: string): void {
  assert.ok(result, "no Result returned")
  assert.strictEqual(result.ok, false, "expected a failure, got " + JSON.stringify(result))
  assert.strictEqual(result.code, expected, "expected code " + expected)
}

function expectOk(result: Result<unknown>): void {
  assert.ok(result && result.ok === true, "expected ok, got " + JSON.stringify(result))
}

function pad(value: number, width: number): string {
  let text = String(value)
  while (text.length < width) text = "0" + text
  return text
}

function localDay(date: Date): string {
  return pad(date.getFullYear(), 4) + "-" + pad(date.getMonth() + 1, 2) + "-" + pad(date.getDate(), 2)
}

// --- trailing spaces -------------------------------------------------------

test("edge: trailing spaces stay inside the segment", () => {
  assert.strictEqual(samePath("C:\\Root ", "C:\\Root"), false)
  assert.strictEqual(samePath("C:\\Root", "C:\\Root "), false)
  assert.strictEqual(isInsideRoot("C:\\Root", "C:\\Root \\a"), false)
  assert.strictEqual(isInsideRoot("C:\\Root ", "C:\\Root \\a"), true)
  assert.strictEqual(isInsideRoot("C:\\Root ", "C:\\Root\\a"), false)
  // validateDirectory does not trim: a trailing space is accepted verbatim.
  const dirText = WIN ? "C:\\Users\\me " : "/Users/me "
  const dir = validateDirectory(dirText)
  expectOk(dir)
  assert.strictEqual(dir.ok === true ? dir.value : undefined, dirText)
})

// --- drive letter without separator ---------------------------------------

test("edge: a bare drive letter is treated like the drive root", () => {
  assert.strictEqual(samePath("C:", "C:\\"), true)
  assert.strictEqual(samePath("C:", "C:/"), true)
  // Documented behaviour: "C:" is drive-relative on Windows, yet it contains C:\a here.
  assert.strictEqual(isInsideRoot("C:", "C:/a"), true)
  assert.strictEqual(joinPath("C:", "leaf"), "C:\\leaf")
  assert.strictEqual(samePath("C:relative", "C:\\relative"), false)
  assert.strictEqual(isInsideRoot("C:", "C:relative"), false)
  assert.strictEqual(joinPath("C:relative", "leaf"), "C:relative\\leaf")
})

// --- mixed separators ------------------------------------------------------

test("edge: mixed separators inside one path", () => {
  assert.strictEqual(samePath("C:/Root\\sub/leaf", "C:\\Root\\sub\\leaf"), true)
  assert.strictEqual(isInsideRoot("C:\\Root/a\\b/", "C:\\Root\\a\\b\\c"), true)
  assert.strictEqual(isInsideRoot("C:\\Root/a", "C:\\Root\\a"), false)
  // joinPath normalises only the seams, never the interior of dir.
  assert.strictEqual(joinPath("C:/Root\\sub", "leaf"), "C:/Root\\sub\\leaf")
  assert.strictEqual(joinPath("C:\\Root", "\\leaf"), "C:\\Root\\leaf")
})

// --- .. that cannot escape -------------------------------------------------

test("edge: .. is clamped at the root and never escapes", () => {
  assert.strictEqual(isInsideRoot("C:\\Root", "C:\\Root\\a\\b\\..\\..\\c"), true)
  assert.strictEqual(isInsideRoot("C:\\Root", "C:\\Root\\a\\..\\.."), false)
  assert.strictEqual(isInsideRoot("C:\\Root", "C:\\Root\\..\\..\\..\\Root\\x"), WIN)
  assert.strictEqual(samePath("C:\\Root\\a\\..\\b", "C:\\Root\\b"), true)
  assert.strictEqual(samePath("C:\\..\\..\\Root", "C:\\Root"), WIN)
})

// --- UNC share -------------------------------------------------------------

test("edge: UNC share with and without subfolder", () => {
  assert.strictEqual(isInsideRoot("\\\\server\\share", "\\\\server\\share\\sub\\deep"), true)
  assert.strictEqual(isInsideRoot("\\\\server\\share\\sub", "\\\\server\\share"), false)
  assert.strictEqual(isInsideRoot("//server/share", "\\\\server\\share\\a"), true)
  assert.strictEqual(samePath("\\\\server\\share\\sub", "//server/share/sub"), true)
  // ".." clamps at the UNC server/share pair on Windows; POSIX only clamps at "/".
  assert.strictEqual(WIN_RULES.isInsideRoot("\\\\server\\share", "\\\\server\\share\\..\\x"), true)
  assert.strictEqual(POSIX_RULES.isInsideRoot("\\\\server\\share", "\\\\server\\share\\..\\x"), false)
  expectOk(WIN_RULES.validateDirectory("\\\\server\\share"))
  expectOk(WIN_RULES.validateDirectory("\\/server/share/inner"))
  expectOk(POSIX_RULES.validateDirectory("/server/share/inner"))
  expectCode(POSIX_RULES.validateDirectory("\\\\server\\share"), "path.notAbsolute")
})

// --- reserved names --------------------------------------------------------

test("edge: reserved device stems in any case, with extensions", () => {
  const reserved: string[] = ["con.txt", "Lpt1", "lpt9.md", "nul.dll", "CoN.dll", "aux.ini"]
  for (let i = 0; i < reserved.length; i += 1) {
    expectCode(validateName(reserved[i] as string), "name.reservedWord")
  }
  const allowed: string[] = ["com0", "lpt10.txt", "conx.txt", "nulify"]
  for (let i = 0; i < allowed.length; i += 1) {
    expectOk(validateName(allowed[i] as string))
  }
})

// --- length boundary -------------------------------------------------------

test("edge: 64 UTF-16 units pass, 65 fail", () => {
  expectOk(validateName("a".repeat(63) + "é"))
  expectCode(validateName("a".repeat(64) + "é"), "name.tooLong")
  expectOk(validateName("a".repeat(60) + ".txt"))
  expectCode(validateName("a".repeat(61) + ".txt"), "name.tooLong")
})

// --- control characters ----------------------------------------------------

test("edge: control characters are rejected by names, lenient in directories", () => {
  expectCode(validateName("a\u007fb"), "name.illegalChars")
  expectCode(validateName("a\u0000b"), "name.illegalChars")
  // Control characters are rejected before the absoluteness check on every platform.
  expectCode(WIN_RULES.validateDirectory("C:\\a\u0001b"), "path.notAbsolute")
  expectCode(WIN_RULES.validateDirectory("C:\\a\tb"), "path.notAbsolute")
  expectCode(POSIX_RULES.validateDirectory("/a\u0001b"), "path.notAbsolute")
  expectCode(POSIX_RULES.validateDirectory("/a\tb"), "path.notAbsolute")
  // Asymmetry: DEL passes validateDirectory although validateName rejects it.
  expectOk(WIN_RULES.validateDirectory("C:\\a\u007fb"))
  expectOk(POSIX_RULES.validateDirectory("/a\u007fb"))
  // Path helpers do not sanitise: a NUL is just another segment character.
  assert.strictEqual(WIN_RULES.isInsideRoot("C:\\Root", "C:\\Root\\a\u0000b"), true)
  assert.strictEqual(POSIX_RULES.isInsideRoot("/Root", "/Root/a\u0000b"), true)
})

// --- slugify ---------------------------------------------------------------

test("edge: slugify drops emoji and cleans accents plus spacing", () => {
  assert.strictEqual(slugify("Hola 🎉 mundo"), "hola-mundo")
  assert.strictEqual(slugify("🎉🎉"), "chat")
  assert.strictEqual(slugify("  Árbol  de   Navidad 🎄 "), "arbol-de-navidad")
  assert.strictEqual(slugify("e\u0301t\u00e9"), "ete")
  assert.strictEqual(slugify("Ñandú_2026"), "nandu-2026")
})

// --- workspaceName ---------------------------------------------------------

test("edge: workspaceName falls back to today on an invalid date", () => {
  const name = workspaceName(NaN, null, [])
  assert.match(name, /^\d{4}-\d{2}-\d{2}-chat$/)
  assert.notStrictEqual(name, "NaN-NaN-NaN-chat")
  const today = localDay(new Date())
  const tomorrow = localDay(new Date(Date.now() + 86400000))
  assert.ok(name === today + "-chat" || name === tomorrow + "-chat", name)
  assert.strictEqual(workspaceName("2026-01-05", null, []).slice(-5), "-chat")
})

test("edge: 1000 collisions silently reuse a taken name", () => {
  const ms = new Date(2026, 0, 5, 12, 0, 0).getTime()
  const taken: string[] = []
  for (let i = 0; i < 1000; i += 1) {
    taken.push(i === 0 ? "2026-01-05-chat" : "2026-01-05-chat-" + (i + 1))
  }
  const name = workspaceName(ms, "chat", taken)
  assert.strictEqual(name, "2026-01-05-chat-999")
  assert.ok(taken.indexOf(name) !== -1, "the suffix loop gave up and returned a taken name")
})

// --- joinPath --------------------------------------------------------------

test("edge: joinPath with empty pieces and drive roots", () => {
  assert.strictEqual(joinPath("", ""), "")
  assert.strictEqual(joinPath(null, undefined), "")
  assert.strictEqual(joinPath("C:\\Root\\", ""), "C:\\Root")
  assert.strictEqual(joinPath("\\\\server\\share\\", ""), "\\\\server\\share")
  assert.strictEqual(joinPath("C:\\", "a"), "C:\\a")
  assert.strictEqual(joinPath("C:\\", "\\a"), "C:\\a")
  // Documented quirk: emptying a drive root collapses "C:\" to "C:".
  assert.strictEqual(joinPath("C:\\", ""), "C:")
})

// --- invariants ------------------------------------------------------------

const CORPUS: string[] = [
  "C:\\Root",
  "C:\\Root\\a",
  "c:/root/A",
  "C:\\",
  "\\\\server\\share",
  "\\\\server\\share\\a",
  "C:\\Root\\a\\..\\b",
  "C:Root",
  "Root\\a",
  "",
  "C:",
]

function joinSeparator(base: string): string {
  if (/^[a-z]:/i.test(base) || base.startsWith("\\\\")) return "\\"
  if (base.startsWith("/")) return "/"
  return SEP
}

const DIRS: string[] = ["C:\\", "C:\\Root", "C:\\Root\\", "C:", "", "\\", "/", "\\\\server\\share", "\\\\server\\share\\"]
const LEAVES: string[] = ["a", "b", "chat 1", "..", ".", "a.b"]

test("property: isInsideRoot implies not samePath", () => {
  for (let i = 0; i < CORPUS.length; i += 1) {
    for (let j = 0; j < CORPUS.length; j += 1) {
      const root: string = CORPUS[i] as string
      const path: string = CORPUS[j] as string
      if (isInsideRoot(root, path)) {
        assert.strictEqual(samePath(root, path), false, "same path inside itself: " + root + " / " + path)
      }
    }
  }
})

test("property: samePath is symmetric", () => {
  for (let i = 0; i < CORPUS.length; i += 1) {
    for (let j = 0; j < CORPUS.length; j += 1) {
      const a: string = CORPUS[i] as string
      const b: string = CORPUS[j] as string
      assert.strictEqual(samePath(a, b), samePath(b, a), "asymmetric: " + a + " / " + b)
    }
  }
})

test("property: samePath is reflexive for non-empty paths", () => {
  for (let i = 0; i < CORPUS.length; i += 1) {
    const value: string = CORPUS[i] as string
    assert.strictEqual(samePath(value, value), value.trim() !== "", "not reflexive: " + JSON.stringify(value))
  }
})

test("property: joinPath only ends with a separator when it is a bare root", () => {
  for (let i = 0; i < DIRS.length; i += 1) {
    for (let j = 0; j < LEAVES.length; j += 1) {
      const dir: string = DIRS[i] as string
      const leaf: string = LEAVES[j] as string
      const joined: string = joinPath(dir, leaf)
      const endsWithSep: boolean = /[\\/]$/.test(joined)
      if (endsWithSep) {
        assert.match(joined, /^([a-zA-Z]:)?[\\/]$/, "unexpected trailing separator: " + JSON.stringify(joined))
      }
      // Idempotence: joining again does not duplicate the separator.
      assert.strictEqual(
        joinPath(joined, leaf),
        joined + joinSeparator(joined) + leaf,
        "unstable join: " + JSON.stringify(joined),
      )
    }
  }
})