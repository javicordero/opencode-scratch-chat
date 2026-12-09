import assert from "node:assert/strict"
import { test } from "node:test"
import { fail, ok, type Result } from "../src/shared/result.ts"

test("ok() wraps any value, including falsy ones", () => {
  const values: unknown[] = [0, "", false, null, undefined, [], {}]
  for (let i = 0; i < values.length; i += 1) {
    const value: unknown = values[i]
    const result = ok(value)
    assert.strictEqual(result.ok, true)
    assert.strictEqual(result.value, value)
    assert.strictEqual("code" in result, false, "ok() must not carry a code")
    assert.strictEqual("detail" in result, false, "ok() must not carry a detail")
  }
})

test("ok() preserves object identity", () => {
  const payload = { id: 1 }
  const result = ok(payload)
  assert.strictEqual(result.ok === true ? result.value : undefined, payload)
})

test("fail() carries a code and an optional detail", () => {
  const bare = fail("name.empty")
  assert.strictEqual(bare.ok, false)
  assert.strictEqual(bare.code, "name.empty")
  assert.strictEqual("detail" in bare, false, "detail must be absent when omitted")

  const detailed = fail("name.tooLong", "65 chars")
  assert.strictEqual(detailed.ok, false)
  assert.strictEqual(detailed.code, "name.tooLong")
  assert.strictEqual(detailed.detail, "65 chars")

  // An empty detail is kept verbatim instead of being dropped.
  const empty = fail("x", "")
  assert.strictEqual(empty.ok === false ? empty.detail : undefined, "")
})

test("fail() never has a value member", () => {
  const bare = fail("boom")
  const detailed = fail("boom", "why")
  assert.strictEqual("value" in bare, false, "value must not exist on a failure")
  assert.strictEqual("value" in detailed, false, "value must not exist on a failure")
  assert.strictEqual((bare as unknown as { value?: unknown }).value, undefined)
  assert.deepStrictEqual(Object.keys(detailed).sort(), ["code", "detail", "ok"])
  assert.deepStrictEqual(Object.keys(bare).sort(), ["code", "ok"])
})

test("Result discriminates on ok and both branches are exhaustive", () => {
  const results: Result<string>[] = [ok("created"), fail("boom")]
  const seen: string[] = []
  for (let i = 0; i < results.length; i += 1) {
    const result = results[i] as Result<string>
    seen.push(result.ok ? "ok:" + result.value : "fail:" + result.code)
  }
  assert.deepStrictEqual(seen, ["ok:created", "fail:boom"])

  const failure = fail("boom")
  assert.strictEqual(failure.ok, false)
  const success = ok(0)
  assert.strictEqual(success.ok, true)
  assert.strictEqual(success.value, 0)
})