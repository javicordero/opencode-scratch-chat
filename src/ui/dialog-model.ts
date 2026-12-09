import { errorField } from "../flows/convert.ts"
import {
  isInsideRoot,
  joinPath,
  parentPath,
  samePath,
  validateDirectory,
  validateName,
} from "../shared/paths.ts"
import { fail, ok, type Result } from "../shared/result.ts"

// The two dialogs' form model: what the fields hold, what the pure validation says, and which
// field a Result code paints. No JSX and no host API, so dialogs.tsx only renders this and the
// tests run it under Node. The codes are Rune's own (`validateName`/`validateDirectory`).

/**
 * Which dialog a form belongs to. Both share the two fields today; the kind keeps their defaults
 * and their copy apart.
 */
export type DialogKind = "project" | "convert" | "adopt"

/** A field of the form, named so an error can be attached to it. */
export type DialogField = "name" | "location"

/** The state of one dialog form. `root`, when known, is the scratch root the target must leave. */
export interface DialogForm {
  readonly kind: DialogKind
  readonly name: string
  readonly location: string
  readonly root?: string
}

/** Values a dialog starts with, such as the suggested name, the saved location and the root. */
export interface DialogSeed {
  readonly name?: string
  readonly location?: string
  readonly root?: string
}

/** A form for the dialog: everything empty, or the seed's own values. */
export function initialForm(kind: DialogKind, seed?: DialogSeed): DialogForm {
  const form: DialogForm = {
    kind,
    name: seed?.name ?? "",
    location: seed?.location ?? "",
  }
  const root = seed?.root
  return root === undefined || root === "" ? form : { ...form, root }
}

/** The form with one field replaced; the previous form is left untouched. */
export function applyField(form: DialogForm, field: DialogField, value: string): DialogForm {
  return field === "name" ? { ...form, name: value } : { ...form, location: value }
}

/**
 * The pure validation, before anything touches the disk: the name first, then the location, the
 * same order the flows check them in. A failure carries the code and detail untouched, so the
 * dialog can show `error.<code>` and flag the field `errorField` names.
 */
export function validateForm(form: DialogForm): Result<{ name: string; location: string }> {
  const name = validateName(form.name)
  if (!name.ok) return carry(name)
  const location = validateDirectory(form.location)
  if (!location.ok) return carry(location)
  const inside = targetInsideRoot(form)
  if (inside !== null) return fail(inside, previewPath(form))
  return ok({ name: name.value, location: location.value })
}

/**
 * The code to show under one field, or null for none. A code the dialog received paints only the
 * field {@link errorField} names; otherwise a field the user typed into shows its own validation.
 * An empty field is how the dialog opens, not something to flag in red (Rune's "empty" state).
 */
export function fieldError(
  form: DialogForm,
  field: DialogField,
  code: string | null | undefined,
): string | null {
  if (typeof code === "string" && code !== "" && errorField(code) === field) return code
  const text = field === "name" ? form.name : form.location
  if (text.trim() === "") return null
  if (field === "name") {
    const name = validateName(text)
    return name.ok ? null : name.code
  }
  const location = validateDirectory(text)
  if (!location.ok) return location.code
  return targetInsideRoot(form)
}

/** The folder the dialog will make: the parent with the name appended, or the parent alone. */
export function previewPath(form: DialogForm): string {
  const location = form.location.trim()
  if (location === "") return ""
  const name = form.name.trim()
  if (name === "") return location
  return joinPath(location, name)
}

// The form's target folder checked against the scratch root: the root is one project already
// (its own .git), so a folder at or under it would not become a project of its own. The target is
// the final folder (parent + name), not just the parent: with the root's parent chosen and the
// root's own leaf as the name, the target is the root again.
function targetInsideRoot(form: DialogForm): string | null {
  const root = typeof form.root === "string" ? form.root.trim() : ""
  if (root === "") return null
  const location = validateDirectory(form.location)
  if (!location.ok) return null
  const name = validateName(form.name)
  const target: string = name.ok ? joinPath(location.value, name.value) : location.value
  return samePath(root, target) || isInsideRoot(root, target) ? "convert.sameFolder" : null
}

/**
 * The parent folder a project dialog should open on. A saved path at or under the scratch root is
 * dropped exactly like an unset or invalid value: the root is already one project (its own .git),
 * so a folder there would not become a project of its own. The root's own parent is then proposed
 * (it exists whenever the root does); only a root with no parent (a drive or share root) leaves the
 * field empty. The dialog never pre-fills a destination the flow is going to refuse.
 */
export function usableProjectLocation(
  saved: string | null | undefined,
  root: string | null | undefined,
): string {
  const text = typeof saved === "string" ? saved.trim() : ""
  const base = typeof root === "string" ? root.trim() : ""
  const usable: boolean =
    text !== "" &&
    validateDirectory(text).ok &&
    (base === "" || (!samePath(base, text) && !isInsideRoot(base, text)))
  if (usable) return text
  if (base === "" || !validateDirectory(base).ok) return ""
  const parent: string = parentPath(base)
  if (parent === "" || samePath(base, parent) || isInsideRoot(base, parent)) return ""
  return parent
}

/** What a project dialog opens with: the parent folder to show and the root to validate against. */
export interface ProjectSeed {
  readonly location: string
  readonly root: string
}

/**
 * The seed of a project dialog, named folder included. It starts from {@link
 * usableProjectLocation} and backs off to an empty field when that parent plus `name` would still
 * land at or inside the root (the root's parent plus the root's own leaf is the root): the dialog
 * must open without an error, and only a choice the user makes may be flagged.
 */
export function projectDialogSeed(
  saved: string | null | undefined,
  root: string | null | undefined,
  name: string,
): ProjectSeed {
  const base = typeof root === "string" ? root.trim() : ""
  const location = usableProjectLocation(saved, base)
  if (location === "" || base === "") return { location, root: base }
  const target: string = joinPath(location, name)
  if (samePath(base, target) || isInsideRoot(base, target)) return { location: "", root: base }
  return { location, root: base }
}

/**
 * Splits a picked folder into its parent and its leaf, so a picker that answers with the final
 * folder can fill both fields: `location` is the parent and `name` the leaf. Both separators are
 * accepted on every platform (a Windows path in a test runs anywhere). A path that is only a root
 * (a drive, a UNC share) or ends in a separator has no leaf: its location is the path itself and
 * the name is left empty for the caller not to overwrite.
 */
export function splitFolderPath(path: string): { location: string; name: string } {
  const text = typeof path === "string" ? path.trim() : ""
  if (text === "") return { location: "", name: "" }
  const body = text.replace(/[\\/]+$/, "")
  if (body === "") return { location: text, name: "" }

  const segments = body.replace(/\\/g, "/").split("/").filter((part) => part !== "")
  const isUnc = /^[\\/]{2}/.test(body)
  const rootCount = /^[a-zA-Z]:$/.test(segments[0] ?? "") ? 1 : isUnc ? 2 : 0
  if (segments.length <= rootCount) {
    // Only the root: a drive keeps a separator so it stays an absolute location.
    if (rootCount === 1) {
      return { location: (segments[0] as string) + (body.indexOf("/") >= 0 ? "/" : "\\"), name: "" }
    }
    return { location: body, name: "" }
  }

  const name = segments[segments.length - 1] as string
  const location = body.replace(/[\\/]+[^\\/]+$/, "")
  return { location, name }
}

// A failed Result as the model reports it: the code and, when it had one, its detail.
function carry(result: { readonly code: string; readonly detail?: string }): Result<never> {
  return result.detail === undefined ? fail(result.code) : fail(result.code, result.detail)
}

export { errorField }
