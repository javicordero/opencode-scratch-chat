import assert from "node:assert/strict"
import { test } from "node:test"
import {
  addRenamedProject,
  applySettingsPatch,
  normalizeBookkeeping,
  normalizeSettings,
  readSettings,
  sameBookkeeping,
  sameSettings,
} from "../src/host/state.ts"

// --- normalizeSettings -----------------------------------------------------

test("normalizeSettings: nothing stored answers the defaults", () => {
  assert.deepStrictEqual(normalizeSettings(undefined), { root: null, location: null, initGit: true })
})

test("normalizeSettings: null and primitives answer the defaults", () => {
  for (const raw of [null, 0, "", "settings", true]) {
    assert.deepStrictEqual(normalizeSettings(raw), { root: null, location: null, initGit: true }, String(raw))
  }
})

test("normalizeSettings: an array is not an object of settings", () => {
  assert.deepStrictEqual(normalizeSettings(["root"]), { root: null, location: null, initGit: true })
})

test("normalizeSettings: a partial object keeps the keys it has and defaults the rest", () => {
  assert.deepStrictEqual(normalizeSettings({ root: "C:/work" }), {
    root: "C:/work",
    location: null,
    initGit: true,
  })
  assert.deepStrictEqual(normalizeSettings({ location: "C:/work/sub" }), {
    root: null,
    location: "C:/work/sub",
    initGit: true,
  })
})

test("normalizeSettings: wrong types fall back key by key", () => {
  assert.deepStrictEqual(normalizeSettings({ root: 42, location: {}, initGit: "yes" }), {
    root: null,
    location: null,
    initGit: true,
  })
})

test("normalizeSettings: empty strings count as unset", () => {
  assert.deepStrictEqual(normalizeSettings({ root: "", location: "" }), {
    root: null,
    location: null,
    initGit: true,
  })
})

test("normalizeSettings: extra keys are dropped and the result is a fresh object", () => {
  const raw = { root: "C:/work", showActions: false, location: "C:/work/sub", legacy: 1 }
  const first = normalizeSettings(raw)
  assert.deepStrictEqual(first, { root: "C:/work", location: "C:/work/sub", initGit: true })
  assert.notStrictEqual(normalizeSettings(raw), first)
})

test("readSettings is the same pure read as normalizeSettings", () => {
  assert.strictEqual(readSettings, normalizeSettings)
})

// --- applySettingsPatch ----------------------------------------------------

const base = { root: "C:/work", location: null, initGit: true }

test("applySettingsPatch: undefined fields keep their current value", () => {
  assert.deepStrictEqual(applySettingsPatch(base, { root: undefined }), base)
  assert.deepStrictEqual(applySettingsPatch(base, {}), base)
})

test("applySettingsPatch: given fields replace their current value", () => {
  assert.deepStrictEqual(applySettingsPatch(base, { location: "C:/work/sub" }), {
    root: "C:/work",
    location: "C:/work/sub",
    initGit: true,
  })
  assert.deepStrictEqual(applySettingsPatch(base, { root: null }), { root: null, location: null, initGit: true })
  assert.deepStrictEqual(applySettingsPatch(base, { initGit: false }), {
    root: "C:/work",
    location: null,
    initGit: false,
  })
})

test("applySettingsPatch: an empty patch value normalizes to unset rather than to the stored text", () => {
  assert.deepStrictEqual(applySettingsPatch(base, { root: "" }), { root: null, location: null, initGit: true })
})

test("applySettingsPatch: the result is complete even when the current value was partial at runtime", () => {
  const partial = { root: "C:/work" } as { root: string; location: string | null; initGit: boolean }
  assert.deepStrictEqual(applySettingsPatch(partial, { location: "C:/work/sub" }), {
    root: "C:/work",
    location: "C:/work/sub",
    initGit: true,
  })
})

// --- sameSettings ----------------------------------------------------------

test("sameSettings: compares every key", () => {
  assert.equal(sameSettings(base, { ...base }), true)
  assert.equal(sameSettings(base, { ...base, root: null }), false)
  assert.equal(sameSettings(base, { ...base, location: "C:/work/sub" }), false)
  assert.equal(sameSettings(base, { ...base, initGit: false }), false)
})

// --- bookkeeping -----------------------------------------------------------

const empty = { renamed: [] }

test("normalizeBookkeeping: nothing stored answers fresh empty lists", () => {
  assert.deepStrictEqual(normalizeBookkeeping(undefined), empty)
  assert.deepStrictEqual(normalizeBookkeeping(null), empty)
  assert.deepStrictEqual(normalizeBookkeeping(["x"]), empty)
  assert.deepStrictEqual(normalizeBookkeeping("x"), empty)
})

test("normalizeBookkeeping: keeps only non-empty strings", () => {
  assert.deepStrictEqual(normalizeBookkeeping({ renamed: ["p1", "", 3, "p2", null] }), {
    renamed: ["p1", "p2"],
  })
})

test("normalizeBookkeeping: a leftover pendingDeletes key is ignored", () => {
  assert.deepStrictEqual(normalizeBookkeeping({ renamed: ["p1"], pendingDeletes: ["d1"] }), {
    renamed: ["p1"],
  })
})

test("addRenamedProject: marks once and ignores an already marked or empty id", () => {
  const once = addRenamedProject(empty, "p1")
  assert.deepStrictEqual(once.renamed, ["p1"])
  assert.deepStrictEqual(addRenamedProject(once, "p1").renamed, ["p1"])
  assert.deepStrictEqual(addRenamedProject(empty, "").renamed, [])
})

test("pure helpers never mutate the state they receive", () => {
  const state = addRenamedProject(empty, "p1")
  addRenamedProject(state, "p2")
  assert.deepStrictEqual(state, { renamed: ["p1"] })
})

test("sameBookkeeping: compares the renamed list in order", () => {
  assert.equal(sameBookkeeping({ renamed: ["p1"] }, { renamed: ["p1"] }), true)
  assert.equal(sameBookkeeping({ renamed: ["p1"] }, { renamed: ["p1", "p2"] }), false)
  assert.equal(sameBookkeeping({ renamed: ["p1", "p2"] }, { renamed: ["p2", "p1"] }), false)
})
