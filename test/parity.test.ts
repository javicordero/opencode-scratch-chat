// Parity with Rune: the keybinds, the copy keys and the sentences the port must keep. These are
// the contract the rest of the port fills in, so a failure names the missing piece rather than a
// broken invariant of the plugin itself.

import assert from "node:assert/strict"
import { test } from "node:test"
import { KEYBINDS } from "../src/ui/keybinds.ts"
import { en, es } from "../src/ui/i18n.ts"

type Dict = Record<string, string>

// Read through a plain record so a missing key fails an assertion instead of the compiler, and the
// copy can be compared without `as const` narrowing every string to its literal type.
const binds = KEYBINDS as unknown as Dict

const locales: ReadonlyArray<readonly [string, Dict]> = [
  ["en", en as unknown as Dict],
  ["es", es as unknown as Dict],
]

/** Every key the port must carry in both locales, as the commands, dialogs and settings read them. */
const PARITY_KEYS: readonly string[] = [
  "command.new.title",
  "command.project.title",
  "command.convert.title",
  "command.adopt.title",
  "command.settings.title",
  "dialog.project.title",
  "dialog.convert.title",
  "session.convert",
  "session.adopt",
  "pill.convert",
  "pill.adopt",
  "settings.shortcut",
  "settings.convertShortcut",
  "settings.shortcut.unbound",
]

/** Commands that must have no default chord, as in Rune. */
const UNBOUND_COMMANDS: readonly string[] = ["settings", "delete"]

test("KEYBINDS carries the four chords, distinct, and leaves the rest unbound", () => {
  const expected: ReadonlyArray<readonly [string, string]> = [
    ["newChat", "mod+alt+shift+n"],
    ["newProject", "mod+alt+shift+m"],
    ["convert", "mod+shift+c"],
    ["adopt", "mod+shift+e"],
  ]
  for (const [name, chord] of expected) {
    assert.equal(binds[name], chord, "KEYBINDS." + name + " must be " + chord)
  }
  const chords = expected.map(([, chord]) => chord)
  assert.equal(new Set(chords).size, chords.length, "the four chords must be distinct")
  for (const name of UNBOUND_COMMANDS) {
    assert.equal(binds[name], undefined, "KEYBINDS." + name + " must have no chord")
  }
})

test("both locales carry every key the port reads", () => {
  for (const [locale, catalog] of locales) {
    for (const key of PARITY_KEYS) {
      const value = catalog[key]
      assert.equal(typeof value, "string", locale + ' is missing "' + key + '"')
      assert.notEqual(value.trim(), "", locale + '["' + key + '"] is empty')
    }
  }
})

test("no message says draft or borrador", () => {
  for (const [locale, catalog] of locales) {
    for (const [key, value] of Object.entries(catalog)) {
      assert.doesNotMatch(value, /draft|borrador/i, locale + '["' + key + '"] still says "' + value + '"')
    }
  }
})

test("the two folder-exists errors are distinct and not the generic path one", () => {
  const name = en["error.name.exists"]
  const target = en["error.target.exists"]
  const generic = en["error.path.exists"]

  assert.equal(typeof name, "string", 'en is missing "error.name.exists"')
  assert.equal(typeof target, "string", 'en is missing "error.target.exists"')
  assert.notEqual(name, target, "the name and target errors must read differently")
  assert.doesNotMatch(name, /path\b.*exists/i, "the name error must not be the generic path one")
  assert.doesNotMatch(target, /path\b.*exists/i, "the target error must not be the generic path one")
  assert.notEqual(name, generic, "the name error must not reuse error.path.exists")
  assert.notEqual(target, generic, "the target error must not reuse error.path.exists")
})

test("the English copy matches Rune's sentences", () => {
  assert.equal(en["command.new.title"], "New scratch session")
  assert.equal(en["command.convert.title"], "Convert to Project")
  assert.equal(en["command.adopt.title"], "Convert to project\u2026")
  assert.equal(en["command.settings.title"], "Scratch Chat Settings")
})

test("the root-conversation action is called Convert to project, not Adopt", () => {
  assert.equal(en["command.adopt.title"], "Convert to project\u2026")
  assert.equal(es["command.adopt.title"], "Convertir en proyecto\u2026")
  assert.equal(en["pill.adopt"], "Convert to project\u2026")
  assert.equal(es["pill.adopt"], "Convertir en proyecto\u2026")
  assert.equal(en["session.adopt"], "Convert to project\u2026")
  assert.equal(es["session.adopt"], "Convertir en proyecto\u2026")
  for (const [locale, catalog] of locales) {
    for (const [key, value] of Object.entries(catalog)) {
      assert.doesNotMatch(value, /adopt/i, locale + '["' + key + '"] still says "' + value + '"')
    }
  }
})