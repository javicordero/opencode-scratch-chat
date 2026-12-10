// The keybind table is plain data, so it is checked without a host: every value must be one
// lowercase chord in the grammar `parseStroke` accepts, every chord must go through `mod` (never
// ctrl or meta, which mean different keys per OS), no two commands may share a chord once `mod` is
// expanded to ctrl and meta, and none may take a chord the OS, the terminal or the app already
// reserves. `alt` is allowed by product decision (Rune's restored defaults): on Windows/Linux
// `ctrl+alt` is AltGr, so an AltGr chord can be swallowed on European layouts, and on macOS
// `option+shift` can be a dead key; both are documented in `src/ui/keybinds.ts` and rebindable.

import assert from "node:assert/strict"
import { test } from "node:test"
import { KEYBINDS } from "../src/ui/keybinds.ts"

type Entries = ReadonlyArray<readonly [string, string]>

const entries: Entries = Object.entries(KEYBINDS)

// The modifiers `parseStroke` accepts, each mapped to the name the host resolves it to.
const CANONICAL_MODIFIER: Readonly<Record<string, string>> = {
  ctrl: "ctrl",
  control: "ctrl",
  meta: "meta",
  cmd: "meta",
  command: "meta",
  mod: "mod",
  alt: "alt",
  option: "alt",
  shift: "shift",
}

// The named keys `displayKeybindParts` maps; any other key must be a lowercase letter or a digit.
const NAMED_KEYS: ReadonlySet<string> = new Set([
  "space",
  "tab",
  "enter",
  "return",
  "escape",
  "esc",
  "backspace",
  "delete",
  "insert",
  "home",
  "end",
  "pageup",
  "pagedown",
  "up",
  "down",
  "left",
  "right",
  "comma",
  "plus",
])

type Chord = { modifiers: readonly string[]; key: string }

function isKey(token: string): boolean {
  return /^[a-z0-9]$/.test(token) || NAMED_KEYS.has(token)
}

/** Parses one value as a single chord, canonicalizing its modifiers, and asserts it is well formed. */
function parseChord(name: string, chord: string): Chord {
  assert.doesNotMatch(chord, /,/, name + " must be a single chord, not a sequence: " + chord)
  assert.equal(chord, chord.toLowerCase(), name + " must be lowercase: " + chord)
  const tokens: readonly string[] = chord.split("+")
  const key: string = tokens[tokens.length - 1]
  assert.ok(isKey(key), name + " ends in an unknown key: " + key)
  const modifiers: string[] = []
  for (const token of tokens.slice(0, -1)) {
    const modifier: string = CANONICAL_MODIFIER[token]
    assert.notEqual(modifier, undefined, name + " has an unknown modifier: " + token)
    modifiers.push(modifier)
  }
  assert.equal(new Set(modifiers).size, modifiers.length, name + " repeats a modifier: " + chord)
  return { modifiers, key }
}

/** The chord as each OS resolves it: `mod` becomes ctrl on Windows/Linux and meta on macOS. */
function variants(chord: string): readonly string[] {
  const { modifiers, key } = parseChord("keybind", chord)
  const others: readonly string[] = modifiers.filter((modifier: string): boolean => modifier !== "mod")
  const bases: ReadonlyArray<readonly string[]> = modifiers.includes("mod") ? [["ctrl"], ["meta"]] : [[]]
  return bases.map((base: readonly string[]): string => [...base, ...others, key].join("+"))
}

test("every keybind is one lowercase chord in the host grammar", () => {
  assert.ok(entries.length > 0, "the keybind table is empty")
  for (const [name, chord] of entries) {
    parseChord(name, chord)
  }
})

test("every keybind uses mod and never ctrl or meta", () => {
  for (const [name, chord] of entries) {
    const { modifiers } = parseChord(name, chord)
    assert.ok(modifiers.includes("mod"), name + " must use mod: " + chord)
    for (const forbidden of ["ctrl", "meta"]) {
      assert.ok(!modifiers.includes(forbidden), name + " must not use " + forbidden + ": " + chord)
    }
  }
})

test("expanded per OS, no two commands share a chord", () => {
  const seen: Map<string, string> = new Map()
  for (const [name, chord] of entries) {
    for (const variant of variants(chord)) {
      const owner: string | undefined = seen.get(variant)
      assert.equal(owner, undefined, name + " and " + String(owner) + " both resolve to " + variant)
      seen.set(variant, name)
    }
  }
})

// Chords the app, the terminal or the OS keeps: DevTools (i, j) and IBus on Linux (u).
// `mod+shift+c` (Convert) and the `alt` chords are no longer denied: they are Rune's restored
// defaults, accepted as a product decision despite AltGr on Windows/Linux and dead keys on macOS
// (see the header of this file and `src/ui/keybinds.ts`).
const DENYLIST: readonly string[] = ["mod+shift+i", "mod+shift+j", "mod+shift+u"]

test("no command takes a reserved chord", () => {
  const reserved: Set<string> = new Set()
  for (const chord of DENYLIST) {
    for (const variant of variants(chord)) reserved.add(variant)
  }
  for (const [name, chord] of entries) {
    for (const variant of variants(chord)) {
      assert.ok(!reserved.has(variant), name + " takes a reserved chord: " + variant)
    }
  }
})