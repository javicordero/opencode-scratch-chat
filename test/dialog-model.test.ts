import assert from "node:assert/strict"
import { test } from "node:test"
import { createPathRules, isInsideRoot, type PathPlatform, type PathRules } from "../src/shared/paths.ts"
import {
  applyField,
  errorField,
  fieldError,
  initialForm,
  previewPath,
  projectDialogSeed,
  usableProjectLocation,
  validateForm,
  type DialogForm,
} from "../src/ui/dialog-model.ts"

// The dialogs' pure model: the form state, the validation codes Rune used, and which field a code
// paints. Nothing here renders or touches the host.

// The model is bound to the host's path rules and CI runs this file on Windows, macOS and Linux,
// so every path expectation is derived from the same rules the host uses, never from one OS.
function hostPlatform(): PathPlatform {
  if (process.platform === "win32") return "win32"
  if (process.platform === "darwin") return "darwin"
  return "linux"
}

const RULES: PathRules = createPathRules(hostPlatform())

// An absolute location on this host.
const LOCATION = RULES.platform === "win32" ? "C:\\Work" : "/work"
const JOINED = LOCATION + RULES.separator + "app"

function form(name: string, location: string): DialogForm {
  return { kind: "project", name, location }
}

test("initialForm starts empty, and carries the seed it is given", () => {
  assert.deepEqual(initialForm("project"), { kind: "project", name: "", location: "" })
  assert.deepEqual(initialForm("convert"), { kind: "convert", name: "", location: "" })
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
  assert.deepEqual(applyField(before, "location", LOCATION + RULES.separator + "elsewhere"), {
    kind: "project",
    name: "app",
    location: LOCATION + RULES.separator + "elsewhere",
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
  const wildcard = validateForm(form("app", LOCATION + RULES.separator + "*"))
  assert.equal(wildcard.ok === false && wildcard.code, "path.notAbsolute")
  const question = validateForm(form("app", LOCATION + RULES.separator + "chat?"))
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
  // A UNC share is an absolute directory only on Windows.
  const unc = validateForm(form("app", "\\\\server\\share"))
  if (RULES.platform === "win32") {
    assert.equal(unc.ok, true)
  } else {
    assert.equal(unc.ok === false && unc.code, "path.notAbsolute")
  }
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

test("previewPath joins the parent and the name, and shows the parent alone otherwise", () => {
  assert.equal(previewPath(form("", "")), "")
  assert.equal(previewPath(form("", LOCATION)), LOCATION)
  assert.equal(previewPath(form("app", "")), "")
  assert.equal(previewPath(form("app", LOCATION)), JOINED)
  assert.equal(previewPath(form("  app  ", LOCATION + RULES.separator)), JOINED)
})

const ROOT = RULES.platform === "win32" ? "C:\\Users\\someone\\Downloads" : "/home/someone/Downloads"
const ROOT_PARENT = RULES.parentPath(ROOT)
const ROOT_LEAF = "Downloads"
const DRIVE = RULES.platform === "win32" ? "C:\\" : "/"
const TEMP = RULES.platform === "win32" ? "C:\\temp" : "/tmp"
const PROJECT = RULES.platform === "win32" ? "C:\\Projects" : "/home/someone/Projects"
const DESKTOP = RULES.platform === "win32" ? "C:\\Users\\someone\\Desktop" : "/home/someone/Desktop"

test("usableProjectLocation never pre-fills the scratch root or a folder inside it", () => {
  // The root and its children would stay in the Scratch Chats project: the root's parent is used.
  assert.equal(usableProjectLocation(ROOT, ROOT), ROOT_PARENT)
  assert.equal(usableProjectLocation(ROOT + RULES.separator + "2026-12-09-chat", ROOT), ROOT_PARENT)
  // Case folding is the host's: NTFS/APFS read the lowered path as the root, Linux keeps it.
  const lowered = ROOT.toLowerCase()
  const folds = RULES.samePath(ROOT, lowered)
  assert.equal(
    usableProjectLocation(lowered, ROOT),
    folds ? ROOT_PARENT : lowered,
    folds ? "case is folded" : "case is exact",
  )
  // A real project parent, or no root to compare against, passes through.
  assert.equal(usableProjectLocation(PROJECT, ROOT), PROJECT)
  assert.equal(usableProjectLocation(PROJECT, null), PROJECT)
  assert.equal(usableProjectLocation("  " + PROJECT + "  ", ROOT), PROJECT)
  // Nothing saved (or nothing valid) falls back to the root's parent, never the root.
  assert.equal(usableProjectLocation(null, ROOT), ROOT_PARENT)
  assert.equal(usableProjectLocation("", ROOT), ROOT_PARENT)
  assert.equal(usableProjectLocation("   ", ROOT), ROOT_PARENT)
  assert.equal(usableProjectLocation("relative", ROOT), ROOT_PARENT)
  // A root with no parent (a drive or share root) or not absolute can only leave the field empty.
  assert.equal(usableProjectLocation(TEMP, DRIVE), "")
  assert.equal(usableProjectLocation(null, "Downloads"), "")
  assert.equal(usableProjectLocation(null, null), "")
  // A POSIX root contains every absolute POSIX path, so nothing under it is proposed either.
  assert.equal(usableProjectLocation("/tmp/x", "/"), "")
})

test("projectDialogSeed never opens on the root, even when the name is the root's leaf", () => {
  assert.deepEqual(projectDialogSeed(null, ROOT, "app1"), {
    location: ROOT_PARENT,
    root: ROOT,
  })
  // The root's parent plus the root's own leaf rebuilds the root: the field opens empty instead.
  assert.deepEqual(projectDialogSeed(null, ROOT, ROOT_LEAF), { location: "", root: ROOT })
  // A saved Desktop is kept: the named folder lands outside the root.
  assert.deepEqual(projectDialogSeed(DESKTOP, ROOT, "app1"), {
    location: DESKTOP,
    root: ROOT,
  })
  // The POSIX root has no parent: the field opens empty rather than on "/".
  assert.deepEqual(projectDialogSeed(null, "/", "app1"), { location: "", root: "/" })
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
    applyField(opened, "location", ROOT_PARENT),
    "name",
    ROOT_LEAF,
  )
  assert.equal(fieldError(rebuildsRoot, "location", null), "convert.sameFolder")
  assert.equal(validateForm(rebuildsRoot).ok, false)
})
