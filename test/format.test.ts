import assert from "node:assert/strict"
import { test } from "node:test"
import { formatCount, formatTimestamp, shortenPath } from "../src/ui/format.ts"

// A lone high or low surrogate means a code point was cut in half.
const LONE_SURROGATE: RegExp =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/

function expectShortened(path: string, max: number): string {
  const out: string = shortenPath(path, max)
  assert.ok(out.length <= max, "expected <= " + max + " chars, got " + out.length + ": " + out)
  assert.ok(!LONE_SURROGATE.test(out), "split surrogate pair: " + JSON.stringify(out))
  return out
}

// --- shortenPath -----------------------------------------------------------

test("shortenPath: paths at or under max are returned unchanged", () => {
  assert.strictEqual(shortenPath("C:\\tmp"), "C:\\tmp")
  assert.strictEqual(shortenPath("C:\\tmp", 6), "C:\\tmp")
  assert.strictEqual(shortenPath("C:\\tmp", 5).length, 5)

  const exact: string = "C:\\" + "a".repeat(36)
  assert.strictEqual(exact.length, 39)
  assert.strictEqual(shortenPath(exact, 39), exact)
  assert.ok(shortenPath(exact, 38).length <= 38)
})

test("shortenPath: keeps the drive and the last segment", () => {
  const long: string =
    "C:\\Users\\someone\\Desktop\\open-code-scratch-chat\\Scratch Chat"
  const out: string = expectShortened(long, 48)
  assert.strictEqual(
    out,
    "C:\\Users\\someone\\Desktop\\open-co...\\Scratch Chat",
  )
  assert.ok(out.startsWith("C:\\"))
  assert.ok(out.endsWith("\\Scratch Chat"))
  assert.ok(out.includes("..."))
  assert.ok(!out.includes("\\\\"), "doubled separators: " + out)
})

test("shortenPath: keeps a UNC share intact", () => {
  const unc: string = "\\\\server\\share\\deep\\folder\\long-report.txt"
  const out: string = expectShortened(unc, 40)
  assert.ok(out.startsWith("\\\\server\\share\\"), out)
  assert.ok(out.endsWith("\\long-report.txt"), out)

  // Too small for any head: the tail still wins and the share survives.
  const tight: string = expectShortened(unc, 32)
  assert.ok(tight.startsWith("\\\\server\\share\\"), tight)
  assert.ok(tight.includes("..."), tight)
})

test("shortenPath: POSIX paths keep the last segment", () => {
  const support: string = "/home/user/shared/Documents/Sample projects/Scratch Chat"
  const out: string = expectShortened(support, 48)
  assert.strictEqual(out, "/home/user/shared/Documents/Samp.../Scratch Chat")
  assert.ok(out.endsWith("/Scratch Chat"), out)

  // No head room: the tail survives and the leading slash goes with the elided head.
  const home: string = expectShortened("/home/me/Scratch Chat", 16)
  assert.strictEqual(home, ".../Scratch Chat")
})

test("shortenPath: a POSIX double-slash root is kept, never tripled", () => {
  // format does not know the platform: "//" is read as a share root and kept as written.
  const out: string = expectShortened("//home/me/Scratch Chat", 20)
  assert.strictEqual(out, "//home/me/...ch Chat")
  assert.ok(out.startsWith("//home/me/"), out)
  assert.ok(!out.slice(2).includes("//"), "doubled separators: " + out)
})

test("shortenPath: a trailing separator never doubles the join", () => {
  const withSlash: string =
    "C:\\Users\\someone\\Desktop\\open-code-scratch-chat\\Scratch Chat\\"
  const out: string = expectShortened(withSlash, 48)
  assert.ok(out.endsWith("\\Scratch Chat"), out)
  assert.ok(!out.includes("\\\\"), out)
})

test("shortenPath: tiny budgets degrade to the ellipsis or its prefix", () => {
  const long: string =
    "C:\\Users\\someone\\Desktop\\open-code-scratch-chat\\Scratch Chat"
  assert.strictEqual(shortenPath(long, 0), "")
  assert.strictEqual(shortenPath(long, 1), ".")
  assert.strictEqual(shortenPath(long, 2), "..")
  assert.strictEqual(shortenPath(long, 3), "...")
  expectShortened(long, 4)
  expectShortened(long, 8)
})

test("shortenPath: relative single segments keep their tail", () => {
  const rel: string = "some/deeply/nested/folder/with/a/very/long/name.txt"
  const out: string = expectShortened(rel, 24)
  assert.ok(out.length <= 24, out)
  assert.ok(out.endsWith("name.txt"), out)
  assert.ok(out.includes("..."), out)
})

test("shortenPath: never splits surrogate pairs at any budget", () => {
  const path: string = "C:\\Chats\\" + "🦀".repeat(12) + "\\deep\\notes.md"
  for (let max = 4; max <= 48; max += 1) {
    expectShortened(path, max)
  }
  const out: string = expectShortened(path, 24)
  assert.ok(out.endsWith("\\notes.md"), out)
  assert.ok(out.includes("🦀"), out)
})

test("shortenPath: an invalid max falls back to 48", () => {
  const long: string = "C:\\" + "x".repeat(60)
  assert.strictEqual(shortenPath(long, Number.NaN), shortenPath(long, 48))
})

// --- formatTimestamp -------------------------------------------------------

test("formatTimestamp: formats the local fields with zero padding", () => {
  assert.strictEqual(formatTimestamp(new Date(2024, 0, 2, 3, 4, 5).getTime()), "2024-01-02 03:04")
  assert.strictEqual(formatTimestamp(new Date(2023, 11, 31, 23, 59, 59).getTime()), "2023-12-31 23:59")
})

test("formatTimestamp: always matches YYYY-MM-DD HH:mm", () => {
  assert.match(formatTimestamp(Date.UTC(2024, 5, 15, 12, 30)), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/)
  assert.match(formatTimestamp(0), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/)
})

test("formatTimestamp: invalid input is empty", () => {
  assert.strictEqual(formatTimestamp(Number.NaN), "")
  assert.strictEqual(formatTimestamp(Infinity), "")
  assert.strictEqual(formatTimestamp(-Infinity), "")
  assert.strictEqual(formatTimestamp(8.64e15 + 1), "")
})

// --- formatCount -----------------------------------------------------------

test("formatCount: singular only for exactly one", () => {
  assert.strictEqual(formatCount(0, "file", "files"), "0 files")
  assert.strictEqual(formatCount(1, "file", "files"), "1 file")
  assert.strictEqual(formatCount(2, "file", "files"), "2 files")
})

test("formatCount: negatives clamp to zero and fractions floor", () => {
  assert.strictEqual(formatCount(-3, "file", "files"), "0 files")
  assert.strictEqual(formatCount(-0.5, "file", "files"), "0 files")
  assert.strictEqual(formatCount(0.5, "file", "files"), "0 files")
  assert.strictEqual(formatCount(1.9, "file", "files"), "1 file")
  assert.strictEqual(formatCount(2.9, "file", "files"), "2 files")
})

test("formatCount: irregular plurals", () => {
  assert.strictEqual(formatCount(1, "child", "children"), "1 child")
  assert.strictEqual(formatCount(5, "child", "children"), "5 children")
  assert.strictEqual(formatCount(1, "person", "people"), "1 person")
  assert.strictEqual(formatCount(0, "entry", "entries"), "0 entries")
})
