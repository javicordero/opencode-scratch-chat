import { errorField } from "../flows/convert.ts"
import { joinPath, validateDirectory, validateName } from "../shared/paths.ts"
import { fail, ok, type Result } from "../shared/result.ts"

// The two dialogs' form model: what the fields hold, what the pure validation says, and which
// field a Result code paints. No JSX and no host API, so dialogs.tsx only renders this and the
// tests run it under Node. The codes are Rune's own (`validateName`/`validateDirectory`).

/**
 * Which dialog a form belongs to. Both share the two fields today; the kind keeps their defaults
 * and their copy apart.
 */
export type DialogKind = "project" | "convert"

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

// A failed Result as the model reports it: the code and, when it had one, its detail.
function carry(result: { readonly code: string; readonly detail?: string }): Result<never> {
  return result.detail === undefined ? fail(result.code) : fail(result.code, result.detail)
}

export { errorField }
