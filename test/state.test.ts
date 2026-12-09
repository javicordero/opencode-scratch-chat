import assert from "node:assert/strict"
import { test } from "node:test"
import { applySettingsPatch, normalizeSettings, readSettings, sameSettings } from "../src/host/state.ts"

// --- normalizeSettings -----------------------------------------------------

test("normalizeSettings: nothing stored answers the defaults", () => {
  assert.deepStrictEqual(normalizeSettings(undefined), { root: null, showActions: true, location: null })
})

test("normalizeSettings: null and primitives answer the defaults", () => {
  for (const raw of [null, 0, "", "settings", true]) {
    assert.deepStrictEqual(normalizeSettings(raw), { root: null, showActions: true, location: null }, String(raw))
  }
})

test("normalizeSettings: an array is not an object of settings", () => {
  assert.deepStrictEqual(normalizeSettings(["root"]), { root: null, showActions: true, location: null })
})

test("normalizeSettings: a partial object keeps the keys it has and defaults the rest", () => {
  assert.deepStrictEqual(normalizeSettings({ root: "C:/work" }), {
    root: "C:/work",
    showActions: true,
    location: null,
  })
  assert.deepStrictEqual(normalizeSettings({ showActions: false }), {
    root: null,
    showActions: false,
    location: null,
  })
})

test("normalizeSettings: wrong types fall back key by key", () => {
  assert.deepStrictEqual(normalizeSettings({ root: 42, showActions: "yes", location: {} }), {
    root: null,
    showActions: true,
    location: null,
  })
})

test("normalizeSettings: empty strings count as unset", () => {
  assert.deepStrictEqual(normalizeSettings({ root: "", location: "" }), {
    root: null,
    showActions: true,
    location: null,
  })
})

test("normalizeSettings: extra keys are dropped and the result is a fresh object", () => {
  const raw = { root: "C:/work", showActions: false, location: "C:/work/sub", legacy: 1 }
  const first = normalizeSettings(raw)
  assert.deepStrictEqual(first, { root: "C:/work", showActions: false, location: "C:/work/sub" })
  assert.notStrictEqual(normalizeSettings(raw), first)
})

test("readSettings is the same pure read as normalizeSettings", () => {
  assert.strictEqual(readSettings, normalizeSettings)
})

// --- applySettingsPatch ----------------------------------------------------

const base = { root: "C:/work", showActions: true, location: null }

test("applySettingsPatch: undefined fields keep their current value", () => {
  assert.deepStrictEqual(applySettingsPatch(base, { root: undefined }), base)
  assert.deepStrictEqual(applySettingsPatch(base, {}), base)
})

test("applySettingsPatch: given fields replace their current value", () => {
  assert.deepStrictEqual(applySettingsPatch(base, { location: "C:/work/sub" }), {
    root: "C:/work",
    showActions: true,
    location: "C:/work/sub",
  })
  assert.deepStrictEqual(applySettingsPatch(base, { showActions: false }), {
    root: "C:/work",
    showActions: false,
    location: null,
  })
  assert.deepStrictEqual(applySettingsPatch(base, { root: null }), { root: null, showActions: true, location: null })
})

test("applySettingsPatch: an empty patch value normalizes to unset rather than to the stored text", () => {
  assert.deepStrictEqual(applySettingsPatch(base, { root: "" }), { root: null, showActions: true, location: null })
})

test("applySettingsPatch: the result is complete even when the current value was partial at runtime", () => {
  const partial = { root: "C:/work" } as { root: string; showActions: boolean; location: string | null }
  assert.deepStrictEqual(applySettingsPatch(partial, { showActions: false }), {
    root: "C:/work",
    showActions: false,
    location: null,
  })
})

// --- sameSettings ----------------------------------------------------------

test("sameSettings: compares every key", () => {
  assert.equal(sameSettings(base, { ...base }), true)
  assert.equal(sameSettings(base, { ...base, root: null }), false)
  assert.equal(sameSettings(base, { ...base, showActions: false }), false)
  assert.equal(sameSettings(base, { ...base, location: "C:/work/sub" }), false)
})
