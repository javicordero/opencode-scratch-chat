import assert from "node:assert/strict"
import { test } from "node:test"
import type { Result } from "../src/shared/result.ts"

// A window has no `process`, so the module must learn the host platform from the browser's own
// hints. Each scenario imports a fresh copy (a query string makes a new module instance) with
// `process` hidden and `navigator` faked, so HOST_RULES is built for that pretend host and the
// result does not depend on the machine running the tests.

const MODULE: string = new URL("../src/shared/paths.ts", import.meta.url).href

interface FakeNavigator {
  platform?: string
  userAgent?: string
  userAgentData?: { platform?: string }
}

interface WindowPaths {
  validateDirectory(path: unknown): Result<string>
  joinPath(dir: unknown, name: unknown): string
  samePath(a: unknown, b: unknown): boolean
}

let sequence = 0

async function importAsWindow(nav: FakeNavigator | undefined): Promise<WindowPaths> {
  const savedProcess = globalThis.process
  const savedNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator")
  try {
    // @ts-expect-error a window has no process
    globalThis.process = undefined
    Object.defineProperty(globalThis, "navigator", {
      value: nav,
      configurable: true,
      enumerable: true,
      writable: true,
    })
    sequence += 1
    return (await import(MODULE + "?window=" + sequence)) as WindowPaths
  } finally {
    globalThis.process = savedProcess
    if (savedNavigator === undefined) {
      delete (globalThis as { navigator?: unknown }).navigator
    } else {
      Object.defineProperty(globalThis, "navigator", savedNavigator)
    }
  }
}

function expectOk(result: Result<unknown>): void {
  assert.ok(result && result.ok === true, "expected ok, got " + JSON.stringify(result))
}

function expectCode(result: Result<unknown>, expected: string): void {
  assert.ok(result, "no Result returned")
  assert.strictEqual(result.ok, false, "expected a failure, got " + JSON.stringify(result))
  assert.strictEqual(result.code, expected)
}

const WINDOWS: FakeNavigator = {
  platform: "Win32",
  userAgent:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
}
const MAC: FakeNavigator = {
  platform: "MacIntel",
  userAgent:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
}
const LINUX: FakeNavigator = {
  platform: "Linux x86_64",
  userAgent:
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
}

test("window on Windows: drive, slash and UNC locations pass; drive-relative ones fail", async () => {
  const rules = await importAsWindow(WINDOWS)
  for (const location of [
    "C:\\Users\\someone\\Desktop",
    "C:/Users/someone/Desktop",
    "\\\\server\\share\\dir",
  ]) {
    expectOk(rules.validateDirectory(location))
  }
  for (const location of ["C:foo", "C:", "relative\\path", "~", "", "   "]) {
    expectCode(rules.validateDirectory(location), "path.notAbsolute")
  }
  // Windows folds case, which is how the win32 rules show through.
  assert.equal(rules.samePath("C:\\Root\\A", "c:\\root\\a"), true)
})

test("window on Linux: POSIX locations pass and Windows ones fail", async () => {
  const rules = await importAsWindow(LINUX)
  for (const location of ["/home/user/x", "/"]) expectOk(rules.validateDirectory(location))
  for (const location of ["C:\\Users\\Usuario\\Desktop", "C:foo"]) {
    expectCode(rules.validateDirectory(location), "path.notAbsolute")
  }
  // Linux compares exactly; a drive-letter base still joins with "\", so the preview was never wrong.
  assert.equal(rules.samePath("/Users/Me", "/users/me"), false)
  assert.equal(
    rules.joinPath("C:\\Users\\Usuario\\Desktop", "single-letter-message"),
    "C:\\Users\\Usuario\\Desktop\\single-letter-message",
  )
})

test("window on macOS: POSIX locations pass, Windows ones fail and case folds", async () => {
  const rules = await importAsWindow(MAC)
  for (const location of ["/home/user/x", "/"]) expectOk(rules.validateDirectory(location))
  for (const location of ["C:\\Users\\Usuario\\Desktop", "C:foo"]) {
    expectCode(rules.validateDirectory(location), "path.notAbsolute")
  }
  assert.equal(rules.samePath("/Users/Me", "/users/me"), true)
})

test("window platform reads userAgentData, then userAgent, then falls back to POSIX", async () => {
  const data = await importAsWindow({ userAgentData: { platform: "Windows" }, userAgent: "" })
  expectOk(data.validateDirectory("C:\\Users\\Usuario\\Desktop"))

  const agent = await importAsWindow({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" })
  assert.equal(agent.samePath("/Users/Me", "/users/me"), true)

  const none = await importAsWindow(undefined)
  expectOk(none.validateDirectory("/home/user/x"))
  expectCode(none.validateDirectory("C:\\Users\\Usuario\\Desktop"), "path.notAbsolute")
})
