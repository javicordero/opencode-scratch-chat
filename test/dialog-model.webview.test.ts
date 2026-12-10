import assert from "node:assert/strict"
import { test } from "node:test"

// The Convert dialog runs in a window, which has no `process`. With a Windows browser hint the
// form model must read `C:\...` with Windows rules, not POSIX ones. The module graph is imported
// fresh (query string) with `process` hidden and `navigator` faked, before HOST_RULES is built.

const MODULE: string = new URL("../src/ui/dialog-model.ts", import.meta.url).href

interface DialogModel {
  validateForm(form: { kind: string; name: string; location: string; root?: string }): {
    ok: boolean
    code?: string
  }
  fieldError(
    form: { kind: string; name: string; location: string; root?: string },
    field: "name" | "location",
    code: string | null,
  ): string | null
  previewPath(form: { kind: string; name: string; location: string; root?: string }): string
}

test("Convert dialog in a Windows window accepts C:\\Users\\Usuario\\Desktop", async () => {
  const savedProcess = globalThis.process
  const savedNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator")
  let model: DialogModel
  try {
    // @ts-expect-error a window has no process
    globalThis.process = undefined
    Object.defineProperty(globalThis, "navigator", {
      value: {
        platform: "Win32",
        userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      },
      configurable: true,
      enumerable: true,
      writable: true,
    })
    model = (await import(MODULE + "?window=win32")) as DialogModel
  } finally {
    globalThis.process = savedProcess
    if (savedNavigator === undefined) {
      delete (globalThis as { navigator?: unknown }).navigator
    } else {
      Object.defineProperty(globalThis, "navigator", savedNavigator)
    }
  }

  const form = {
    kind: "convert",
    name: "single-letter-message",
    location: "C:\\Users\\Usuario\\Desktop",
  }
  assert.equal(model.fieldError(form, "location", null), null)
  assert.equal(model.validateForm(form).ok, true)
  assert.equal(
    model.previewPath(form),
    "C:\\Users\\Usuario\\Desktop\\single-letter-message",
  )
})
