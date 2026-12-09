import { Schema } from "effect"
import { Store, type SetupContext } from "@opencode/plugin/gui"
import type { Settings, SettingsPort } from "../shared/types.ts"

// The GUI settings store. Shape and defaults mirror Rune's `settings` store (root, showActions, location);
// V2 keeps only those three keys, with the rest of Rune's bookkeeping moving to the other host modules.
export const SettingsSchema = Schema.Struct({
  root: Schema.NullOr(Schema.String),
  showActions: Schema.Boolean,
  location: Schema.NullOr(Schema.String),
})

export type StoredSettings = Schema.Schema.Type<typeof SettingsSchema>

export const initial: Settings = { root: null, showActions: true, location: null }

// Stored as `plugin.<id>.prefs` (the store's name is the key). `from` could import Rune's
// `plugin.scratch-chat.settings`, but V2 has no fixed plugin id yet and Rune never published a V2 build, so
// there is nothing reliable to migrate from. Revisit when the id is settled.
export const stores = { prefs: Store.global(SettingsSchema, initial) }

/** The context `createSettings` reads: a setup context whose definition declares this module's stores. */
export type SettingsContext = SetupContext<{ readonly stores: typeof stores }>

// A stored settings object (old, partial, absent or of the wrong type) as the complete shape callers rely on.
// Empty strings count as unset, as they did in Rune, so a cleared field never becomes a workspace root.
export function normalizeSettings(raw: unknown): Settings {
  const source =
    raw !== null && typeof raw === "object" && !Array.isArray(raw) ? (raw as { readonly [key: string]: unknown }) : {}
  return {
    root: typeof source.root === "string" && source.root !== "" ? source.root : null,
    showActions: typeof source.showActions === "boolean" ? source.showActions : initial.showActions,
    location: typeof source.location === "string" && source.location !== "" ? source.location : null,
  }
}

/** Rune's name for the same pure read; kept because the ported callers and tests use it. */
export const readSettings = normalizeSettings

export function sameSettings(a: Settings, b: Settings): boolean {
  return a.root === b.root && a.showActions === b.showActions && a.location === b.location
}

// Merges a patch over the current settings. A field the patch leaves undefined keeps its current value; the
// result is normalized again, so a malformed patch value falls back to the base defaults rather than to
// whatever the store happened to hold.
export function applySettingsPatch(current: Settings, patch: Partial<Settings>): Settings {
  const merged: { [key: string]: unknown } = {
    root: current.root,
    showActions: current.showActions,
    location: current.location,
  }
  if (patch.root !== undefined) merged.root = patch.root
  if (patch.showActions !== undefined) merged.showActions = patch.showActions
  if (patch.location !== undefined) merged.location = patch.location
  return normalizeSettings(merged)
}

export function createSettings(ctx: SettingsContext): SettingsPort {
  return {
    settings: () => normalizeSettings(ctx.stores.prefs.value),
    update(patch) {
      const current = normalizeSettings(ctx.stores.prefs.value)
      const next = applySettingsPatch(current, patch)
      if (sameSettings(current, next)) return
      ctx.stores.prefs.set(next)
    },
  }
}
