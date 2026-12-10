import assert from "node:assert/strict"
import { test } from "node:test"
import { canConvert, suggestedName } from "../src/shared/actions.ts"
import type { SessionView } from "../src/shared/types.ts"

// Ported from Rune actions.test.js: the palette predicates are pure, so no host is involved.
// The locale and command-registration checks of the original test belong to the UI worker.

const ROOT = "C:\\Scratch Chat"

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
const IN_FOLDER: SessionView = session({ id: "s2", directory: ROOT + "\\2026-12-08-chat" })
const OUTSIDE: SessionView = session({ id: "s3", directory: "C:\\Other\\chat" })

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

test("suggestedName: the title as a slug, else the folder's own leaf", () => {
  assert.strictEqual(
    suggestedName(session({ title: "Chat E" }), ROOT + "\\2026-12-08-chat"),
    "chat-e",
  )
  assert.strictEqual(
    suggestedName(session({ title: "  Fix the parser  " }), ROOT + "\\x"),
    "fix-the-parser",
  )
  assert.strictEqual(
    suggestedName(session({ title: "" }), ROOT + "\\2026-12-08-chat"),
    "2026-12-08-chat",
  )
  assert.strictEqual(suggestedName(null, ROOT + "\\leaf"), "leaf")
  assert.strictEqual(suggestedName(session({ title: "" }), ""), "")
})
