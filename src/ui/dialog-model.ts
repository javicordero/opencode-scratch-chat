import { errorField } from "../flows/convert.ts"
import { isInsideRoot, joinPath, samePath, validateDirectory, validateName } from "../shared/paths.ts"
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

/** The state of one dialog form. */
export interface DialogForm {
  readonly kind: DialogKind
  readonly name: string
  readonly location: string
}

/** Values a dialog starts with, such as the suggested name and the saved location. */
export interface DialogSeed {
  readonly name?: string
  readonly location?: string
}

/** A form for the dialog: everything empty, or the seed's own values. */
export function initialForm(kind: DialogKind, seed?: DialogSeed): DialogForm {
  return {
    kind,
    name: seed?.name ?? "",
    location: seed?.location ?? "",
  }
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
  return location.ok ? null : location.code
}

/** The folder the dialog will make: the parent with the name appended, or the parent alone. */
export function previewPath(form: DialogForm): string {
  const location = form.location.trim()
  if (location === "") return ""
  const name = form.name.trim()
  if (name === "") return location
  return joinPath(location, name)
}

/**
 * A saved parent folder for a project dialog, or "" when it cannot hold one. A path at or under
 * the scratch root is dropped exactly like an unset value: the root is already one project (its
 * own .git), so a folder there would not become a project of its own. The dialog never pre-fills
 * a destination the flow is going to refuse.
 */
export function usableProjectLocation(
  saved: string | null | undefined,
  root: string | null | undefined,
): string {
  const text = typeof saved === "string" ? saved.trim() : ""
  if (text === "") return ""
  const base = typeof root === "string" ? root.trim() : ""
  if (base === "") return text
  if (samePath(base, text) || isInsideRoot(base, text)) return ""
  return text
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
