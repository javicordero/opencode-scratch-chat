import assert from "node:assert/strict"
import { test } from "node:test"
import {
  PENDING_DELETES_LIMIT,
  addPendingDeletion,
  addRenamedProject,
  applySettingsPatch,
  clearPendingDeletion,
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

const empty = { renamed: [], pendingDeletes: [] }

test("normalizeBookkeeping: nothing stored answers fresh empty lists", () => {
  assert.deepStrictEqual(normalizeBookkeeping(undefined), empty)
  assert.deepStrictEqual(normalizeBookkeeping(null), empty)
  assert.deepStrictEqual(normalizeBookkeeping(["x"]), empty)
  assert.deepStrictEqual(normalizeBookkeeping("x"), empty)
})

test("normalizeBookkeeping: keeps only non-empty strings", () => {
  assert.deepStrictEqual(normalizeBookkeeping({ renamed: ["p1", "", 3, "p2", null], pendingDeletes: "x" }), {
    renamed: ["p1", "p2"],
    pendingDeletes: [],
  })
})

test("normalizeBookkeeping: the retry queue keeps the newest entries up to the limit", () => {
  const many = Array.from({ length: PENDING_DELETES_LIMIT + 5 }, (_, index) => "d" + index)
  const kept = normalizeBookkeeping({ pendingDeletes: many }).pendingDeletes
  assert.equal(kept.length, PENDING_DELETES_LIMIT)
  assert.equal(kept[0], "d5")
  assert.equal(kept[kept.length - 1], "d" + (PENDING_DELETES_LIMIT + 4))
})

test("addRenamedProject: marks once and ignores an already marked or empty id", () => {
  const once = addRenamedProject(empty, "p1")
  assert.deepStrictEqual(once.renamed, ["p1"])
  assert.deepStrictEqual(addRenamedProject(once, "p1").renamed, ["p1"])
  assert.deepStrictEqual(addRenamedProject(empty, "").renamed, [])
})

test("addPendingDeletion: appends newest last and moves a repeated directory to the end", () => {
  const first = addPendingDeletion(empty, "a")
  const second = addPendingDeletion(first, "b")
  assert.deepStrictEqual(second.pendingDeletes, ["a", "b"])
  assert.deepStrictEqual(addPendingDeletion(second, "a").pendingDeletes, ["b", "a"])
  assert.deepStrictEqual(addPendingDeletion(second, "").pendingDeletes, ["a", "b"])
})

test("addPendingDeletion: keeps the newest entries when over the limit", () => {
  let state: { renamed: string[]; pendingDeletes: string[] } = empty
  for (let index = 0; index < PENDING_DELETES_LIMIT + 2; index += 1) state = addPendingDeletion(state, "d" + index)
  assert.equal(state.pendingDeletes.length, PENDING_DELETES_LIMIT)
  assert.equal(state.pendingDeletes[0], "d2")
  assert.equal(state.pendingDeletes[state.pendingDeletes.length - 1], "d" + (PENDING_DELETES_LIMIT + 1))
})

test("clearPendingDeletion: removes one directory and keeps an unchanged state as is", () => {
  const state = addPendingDeletion(addPendingDeletion(empty, "a"), "b")
  const cleared = clearPendingDeletion(state, "a")
  assert.deepStrictEqual(cleared.pendingDeletes, ["b"])
  assert.strictEqual(clearPendingDeletion(state, "missing"), state)
  assert.strictEqual(clearPendingDeletion(state, ""), state)
})

test("pure helpers never mutate the state they receive", () => {
  const state = addRenamedProject(addPendingDeletion(empty, "a"), "p1")
  addRenamedProject(state, "p2")
  addPendingDeletion(state, "b")
  clearPendingDeletion(state, "a")
  assert.deepStrictEqual(state, { renamed: ["p1"], pendingDeletes: ["a"] })
})

test("sameBookkeeping: compares both lists in order", () => {
  assert.equal(sameBookkeeping({ renamed: ["p1"], pendingDeletes: ["a"] }, { renamed: ["p1"], pendingDeletes: ["a"] }), true)
  assert.equal(sameBookkeeping({ renamed: ["p1"], pendingDeletes: ["a"] }, { renamed: ["p1"], pendingDeletes: ["a", "b"] }), false)
  assert.equal(sameBookkeeping({ renamed: ["p1", "p2"], pendingDeletes: [] }, { renamed: ["p2", "p1"], pendingDeletes: [] }), false)
})
