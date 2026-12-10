import assert from "node:assert/strict"
import { test } from "node:test"
import { canConvert, suggestedName } from "../src/shared/actions.ts"
import { createPathRules, joinPath } from "../src/shared/paths.ts"
import type { SessionView } from "../src/shared/types.ts"

// Ported from Rune actions.test.js: the palette predicates are pure, so no host is involved.
// The locale and command-registration checks of the original test belong to the UI worker.

// Fixtures use the host's own path model, so the same expectations hold on win32, darwin and linux.
const PLATFORM: "win32" | "darwin" | "linux" =
  process.platform === "win32" ? "win32" : process.platform === "darwin" ? "darwin" : "linux"
const ROOT = PLATFORM === "win32" ? "C:\\Scratch Chat" : "/home/me/Scratch Chat"
const OTHER = PLATFORM === "win32" ? "C:\\Other" : "/Other"

function session(overrides: Partial<SessionView> = {}): SessionView {
  return {
    id: "s1",
    directory: ROOT,
    title: "Chat",
    server: "srv",
    busy: false,
    ...overrides,
  }
}

const AT_ROOT: SessionView = session({ id: "s1", directory: ROOT })
const IN_FOLDER: SessionView = session({ id: "s2", directory: joinPath(ROOT, "2026-12-08-chat") })
const OUTSIDE: SessionView = session({ id: "s3", directory: joinPath(OTHER, "chat") })

test("canConvert: the root conversation and any chat folder under the root, not busy", () => {
  assert.strictEqual(canConvert(AT_ROOT, ROOT), true)
  assert.strictEqual(canConvert(IN_FOLDER, ROOT), true)
  assert.strictEqual(canConvert(OUTSIDE, ROOT), false)
  assert.strictEqual(
    canConvert(session({ directory: IN_FOLDER.directory, busy: true }), ROOT),
    false,
  )
  assert.strictEqual(canConvert(session({ directory: ROOT, busy: true }), ROOT), false)
  assert.strictEqual(canConvert(null, ROOT), false)
  assert.strictEqual(canConvert(AT_ROOT, ""), false)
})

test("canConvert: case folding follows the host (win32/darwin fold, linux does not)", () => {
  const folds = createPathRules(PLATFORM).sameSegment("A", "a")
  assert.strictEqual(canConvert(session({ directory: ROOT.toLowerCase() }), ROOT), folds)
  assert.strictEqual(canConvert(AT_ROOT, ROOT.toLowerCase()), folds)
})

test("suggestedName: the title as a slug, else the folder's own leaf", () => {
  assert.strictEqual(
    suggestedName(session({ title: "Chat E" }), joinPath(ROOT, "2026-12-08-chat")),
    "chat-e",
  )
  assert.strictEqual(
    suggestedName(session({ title: "  Fix the parser  " }), joinPath(ROOT, "x")),
    "fix-the-parser",
  )
  assert.strictEqual(
    suggestedName(session({ title: "" }), joinPath(ROOT, "2026-12-08-chat")),
    "2026-12-08-chat",
  )
  assert.strictEqual(suggestedName(null, joinPath(ROOT, "leaf")), "leaf")
  assert.strictEqual(suggestedName(session({ title: "" }), ""), "")
})
