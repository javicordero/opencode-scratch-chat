import assert from "node:assert/strict"
import { test } from "node:test"
import { isInsideRoot } from "../src/shared/paths.ts"
import {
  applyField,
  errorField,
  fieldError,
  initialForm,
  previewPath,
  projectDialogSeed,
  splitFolderPath,
  usableProjectLocation,
  validateForm,
  type DialogForm,
} from "../src/ui/dialog-model.ts"

// The dialogs' pure model: the form state, the validation codes Rune used, and which field a code
// paints. Nothing here renders or touches the host.

const LOCATION = "C:\\Work"

function form(name: string, location: string): DialogForm {
  return { kind: "project", name, location }
}

test("initialForm starts empty, and carries the seed it is given", () => {
  assert.deepEqual(initialForm("project"), { kind: "project", name: "", location: "" })
  assert.deepEqual(initialForm("convert"), { kind: "convert", name: "", location: "" })
  assert.deepEqual(initialForm("adopt"), { kind: "adopt", name: "", location: "" })
  assert.deepEqual(initialForm("convert", { name: "chat-1", location: LOCATION }), {
    kind: "convert",
    name: "chat-1",
    location: LOCATION,
  })
  assert.deepEqual(initialForm("convert", { name: "chat-1", location: LOCATION, root: "C:\\Root" }), {
    kind: "convert",
    name: "chat-1",
    location: LOCATION,
    root: "C:\\Root",
  })
  // An empty root is no root: the form stays the plain shape.
  assert.deepEqual(initialForm("convert", { location: LOCATION, root: "" }), {
    kind: "convert",
    name: "",
    location: LOCATION,
  })
})

test("applyField replaces one field and leaves the given form untouched", () => {
  const before = form("app", LOCATION)
  const named = applyField(before, "name", "other")
  assert.deepEqual(named, { kind: "project", name: "other", location: LOCATION })
  assert.deepEqual(before, { kind: "project", name: "app", location: LOCATION })
  assert.notEqual(named, before)
  assert.deepEqual(applyField(before, "location", "C:\\Elsewhere"), {
    kind: "project",
    name: "app",
    location: "C:\\Elsewhere",
  })
})

test("validateForm reports an empty name as name.empty", () => {
  const result = validateForm(form("", LOCATION))
  assert.equal(result.ok, false)
  assert.equal(result.ok === false && result.code, "name.empty")
  assert.equal(validateForm(form("   ", LOCATION)).ok, false)
})

test("validateForm rejects illegal, reserved and trailing characters in the name", () => {
  const codes = ["a/b", "a:b", "a*b", "a?b", "CON", "lpt1.txt", "name.", "name "].map((name) => {
    const result = validateForm(form(name, LOCATION))
    return result.ok === false ? result.code : "ok"
  })
  assert.deepEqual(codes, [
    "name.illegalChars",
    "name.illegalChars",
    "name.illegalChars",
    "name.illegalChars",
    "name.reservedWord",
    "name.reservedWord",
    "name.trailingDotSpace",
    "name.trailingDotSpace",
  ])
  const long = validateForm(form("a".repeat(65), LOCATION))
  assert.equal(long.ok === false && long.code, "name.tooLong")
})

test("validateForm rejects a relative location and one with wildcards", () => {
  const relative = validateForm(form("app", "Work"))
  assert.equal(relative.ok === false && relative.code, "path.notAbsolute")
  const wildcard = validateForm(form("app", "C:\\Work\\*"))
  assert.equal(wildcard.ok === false && wildcard.code, "path.notAbsolute")
  const question = validateForm(form("app", "C:\\Work\\chat?"))
  assert.equal(question.ok === false && question.code, "path.notAbsolute")
  const empty = validateForm(form("app", ""))
  assert.equal(empty.ok === false && empty.code, "path.notAbsolute")
})

test("validateForm answers the name before the location, as the flows do", () => {
  const both = validateForm(form("a/b", "relative"))
  assert.equal(both.ok === false && both.code, "name.illegalChars")
})

test("validateForm passes a valid form through unchanged", () => {
  assert.deepEqual(validateForm(form("app", LOCATION)), {
    ok: true,
    value: { name: "app", location: LOCATION },
  })
  const unc = validateForm(form("app", "\\\\server\\share"))
  assert.equal(unc.ok, true)
})

test("fieldError paints only the field the code names", () => {
  assert.equal(errorField("name.exists"), "name")
  assert.equal(errorField("name.illegalChars"), "name")
  assert.equal(errorField("target.exists"), "name")
  assert.equal(errorField("path.notWritable"), "location")
  assert.equal(errorField("copy.failed"), null)
  assert.equal(errorField("move.failed"), null)
  assert.equal(errorField(""), null)
  assert.equal(errorField(null), null)

  const valid = form("app", LOCATION)
  assert.equal(fieldError(valid, "name", "clone.failed"), null)
  assert.equal(fieldError(valid, "name", "target.exists"), "target.exists")
  assert.equal(fieldError(valid, "name", "path.notWritable"), null)
  assert.equal(fieldError(valid, "location", "path.notWritable"), "path.notWritable")
  assert.equal(fieldError(valid, "location", "name.exists"), null)
  assert.equal(fieldError(valid, "location", "convert.sameFolder"), "convert.sameFolder")
})

test("fieldError shows a typed field's own validation, but never an empty one", () => {
  assert.equal(fieldError(form("", ""), "name", null), null)
  assert.equal(fieldError(form("", ""), "location", null), null)
  assert.equal(fieldError(form("a/b", LOCATION), "name", null), "name.illegalChars")
  assert.equal(fieldError(form("app", "relative"), "location", null), "path.notAbsolute")
  assert.equal(fieldError(form("app", LOCATION), "name", null), null)
  assert.equal(fieldError(form("app", LOCATION), "location", null), null)
})

test("splitFolderPath splits a Windows folder into its parent and leaf, with either separator", () => {
  assert.deepEqual(splitFolderPath("C:\\Work\\app"), { location: "C:\\Work", name: "app" })
  assert.deepEqual(splitFolderPath("C:/Work/app"), { location: "C:/Work", name: "app" })
  assert.deepEqual(splitFolderPath("C:\\Work\\app\\"), { location: "C:\\Work", name: "app" })
  assert.deepEqual(splitFolderPath("  C:\\Work\\app  "), { location: "C:\\Work", name: "app" })
})

test("splitFolderPath keeps a root whole and has no leaf for it", () => {
  assert.deepEqual(splitFolderPath(""), { location: "", name: "" })
  assert.deepEqual(splitFolderPath("C:\\"), { location: "C:\\", name: "" })
  assert.deepEqual(splitFolderPath("\\\\server\\share"), {
    location: "\\\\server\\share",
    name: "",
  })
})

test("splitFolderPath understands UNC paths", () => {
  assert.deepEqual(splitFolderPath("\\\\server\\share\\team\\app"), {
    location: "\\\\server\\share\\team",
    name: "app",
  })
})

test("a split folder previews exactly the folder that was picked", () => {
  const picked = "C:\\Work\\app"
  const split = splitFolderPath(picked)
  assert.equal(previewPath({ kind: "adopt", ...split }), picked)
})

test("previewPath joins the parent and the name, and shows the parent alone otherwise", () => {
  assert.equal(previewPath(form("", "")), "")
  assert.equal(previewPath(form("", LOCATION)), LOCATION)
  assert.equal(previewPath(form("app", "")), "")
  assert.equal(previewPath(form("app", LOCATION)), "C:\\Work\\app")
  assert.equal(previewPath(form("  app  ", "C:\\Work\\")), "C:\\Work\\app")
})

const ROOT = "C:\\Users\\someone\\Downloads"

test("usableProjectLocation never pre-fills the scratch root or a folder inside it", () => {
  // The root and its children would stay in the Scratch Chats project: the root's parent is used.
  assert.equal(usableProjectLocation(ROOT, ROOT), "C:\\Users\\someone")
  assert.equal(usableProjectLocation(ROOT + "\\2026-12-09-chat", ROOT), "C:\\Users\\someone")
  assert.equal(usableProjectLocation("c:\\users\\someone\\downloads\\chat", ROOT), "C:\\Users\\someone", "case is folded")
  // A real project parent, or no root to compare against, passes through.
  assert.equal(usableProjectLocation("C:\\Projects", ROOT), "C:\\Projects")
  assert.equal(usableProjectLocation("C:\\Projects", null), "C:\\Projects")
  assert.equal(usableProjectLocation("  C:\\Projects  ", ROOT), "C:\\Projects")
  // Nothing saved (or nothing valid) falls back to the root's parent, never the root.
  assert.equal(usableProjectLocation(null, ROOT), "C:\\Users\\someone")
  assert.equal(usableProjectLocation("", ROOT), "C:\\Users\\someone")
  assert.equal(usableProjectLocation("   ", ROOT), "C:\\Users\\someone")
  assert.equal(usableProjectLocation("relative", ROOT), "C:\\Users\\someone")
  // A root with no parent (a drive) or not absolute can only leave the field empty.
  assert.equal(usableProjectLocation("C:\\temp", "C:\\"), "")
  assert.equal(usableProjectLocation(null, "Downloads"), "")
  assert.equal(usableProjectLocation(null, null), "")
})

test("projectDialogSeed never opens on the root, even when the name is the root's leaf", () => {
  assert.deepEqual(projectDialogSeed(null, ROOT, "app1"), {
    location: "C:\\Users\\someone",
    root: ROOT,
  })
  // The root's parent plus the root's own leaf rebuilds the root: the field opens empty instead.
  assert.deepEqual(projectDialogSeed(null, ROOT, "Downloads"), { location: "", root: ROOT })
  // A saved Desktop is kept: the named folder lands outside the root.
  assert.deepEqual(projectDialogSeed("C:\\Users\\someone\\Desktop", ROOT, "app1"), {
    location: "C:\\Users\\someone\\Desktop",
    root: ROOT,
  })
})

test("a convert dialog opens clean and flags a final folder at or inside the root", () => {
  const seed = projectDialogSeed(null, ROOT, "app1")
  const opened = initialForm("convert", { name: "app1", location: seed.location, root: seed.root })
  assert.equal(isInsideRoot(ROOT, opened.location), false)
  assert.equal(fieldError(opened, "location", null), null)
  assert.equal(validateForm(opened).ok, true)

  // The parent is the root: the final folder is inside it.
  const atRoot = applyField(opened, "location", ROOT)
  assert.equal(fieldError(atRoot, "location", null), "convert.sameFolder")
  assert.equal(validateForm(atRoot).ok, false)

  // The parent is outside, but the name rebuilds the root itself.
  const rebuildsRoot = applyField(
    applyField(opened, "location", "C:\\Users\\someone"),
    "name",
    "Downloads",
  )
  assert.equal(fieldError(rebuildsRoot, "location", null), "convert.sameFolder")
  assert.equal(validateForm(rebuildsRoot).ok, false)
})
