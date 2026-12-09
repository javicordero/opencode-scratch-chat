import { Schema } from "effect"
import { Store, type SetupContext } from "@opencode/plugin/gui"
import type { Settings, SettingsPort } from "../shared/types.ts"

// The GUI settings store. Shape and defaults mirror Rune's `settings` store (root, location), plus the
// `initGit` choice for new project folders; the rest of Rune's bookkeeping lives in the other host modules.
export const SettingsSchema = Schema.Struct({
  root: Schema.NullOr(Schema.String),
  location: Schema.NullOr(Schema.String),
  initGit: Schema.Boolean,
})

export type StoredSettings = Schema.Schema.Type<typeof SettingsSchema>

export const initial: Settings = { root: null, location: null, initGit: true }

// Stored as `plugin.<id>.prefs` (the store's name is the key). `from` could import Rune's
// `plugin.scratch-chat.settings`, but V2 has no fixed plugin id yet and Rune never published a V2 build, so
// there is nothing reliable to migrate from. Revisit when the id is settled.
// Rune's retry bookkeeping: the projects already renamed to "Scratch Chats", and the folders a locked delete
// left behind for a retry. Same shape, same limit.
export const BookkeepingSchema = Schema.Struct({
  renamed: Schema.Array(Schema.String),
  pendingDeletes: Schema.Array(Schema.String),
})

export type StoredBookkeeping = Schema.Schema.Type<typeof BookkeepingSchema>
export type BookkeepingState = { renamed: string[]; pendingDeletes: string[] }

// A locked folder is worth retrying; a list this long is a bug, not a queue. The oldest go first.
export const PENDING_DELETES_LIMIT = 100

export const emptyBookkeeping: BookkeepingState = { renamed: [], pendingDeletes: [] }

export const stores = {
  prefs: Store.global(SettingsSchema, initial),
  bookkeeping: Store.global(BookkeepingSchema, emptyBookkeeping),
}

/** The context this module reads: a setup context whose definition declares this module's stores. */
export type StoresContext = SetupContext<{ readonly stores: typeof stores }>

// A stored settings object (old, partial, absent or of the wrong type) as the complete shape callers rely on.
// Empty strings count as unset, as they did in Rune, so a cleared field never becomes a workspace root.
export function normalizeSettings(raw: unknown): Settings {
  const source =
    raw !== null && typeof raw === "object" && !Array.isArray(raw) ? (raw as { readonly [key: string]: unknown }) : {}
  return {
    root: typeof source.root === "string" && source.root !== "" ? source.root : null,
    location: typeof source.location === "string" && source.location !== "" ? source.location : null,
    initGit: typeof source.initGit === "boolean" ? source.initGit : initial.initGit,
  }
}

/** Rune's name for the same pure read; kept because the ported callers and tests use it. */
export const readSettings = normalizeSettings

export function sameSettings(a: Settings, b: Settings): boolean {
  return a.root === b.root && a.location === b.location && a.initGit === b.initGit
}

// Merges a patch over the current settings. A field the patch leaves undefined keeps its current value; the
// result is normalized again, so a malformed patch value falls back to the base defaults rather than to
// whatever the store happened to hold.
export function applySettingsPatch(current: Settings, patch: Partial<Settings>): Settings {
  const merged: { [key: string]: unknown } = {
    root: current.root,
    location: current.location,
    initGit: current.initGit,
  }
  if (patch.root !== undefined) merged.root = patch.root
  if (patch.location !== undefined) merged.location = patch.location
  if (patch.initGit !== undefined) merged.initGit = patch.initGit
  return normalizeSettings(merged)
}

export function createSettings(ctx: StoresContext): SettingsPort {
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

// The string entries of a stored list, dropping anything else (and empty strings), as Rune did.
export function readStrings(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((item): item is string => typeof item === "string" && item !== "") : []
}

// A stored bookkeeping object as fresh arrays, so callers may mutate what they get back. The retry queue keeps
// only its newest `PENDING_DELETES_LIMIT` entries.
export function normalizeBookkeeping(raw: unknown): BookkeepingState {
  const source = raw !== null && typeof raw === "object" && !Array.isArray(raw) ? raw : {}
  const pending = readStrings((source as { readonly pendingDeletes?: unknown }).pendingDeletes)
  return {
    renamed: readStrings((source as { readonly renamed?: unknown }).renamed),
    pendingDeletes:
      pending.length > PENDING_DELETES_LIMIT ? pending.slice(pending.length - PENDING_DELETES_LIMIT) : pending,
  }
}

export function sameStrings(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index])
}

export function sameBookkeeping(a: BookkeepingState, b: BookkeepingState): boolean {
  return sameStrings(a.renamed, b.renamed) && sameStrings(a.pendingDeletes, b.pendingDeletes)
}

// Idempotent: a project already marked writes nothing.
export function addRenamedProject(state: BookkeepingState, projectId: string): BookkeepingState {
  if (projectId === "" || state.renamed.includes(projectId)) return state
  return { renamed: [...state.renamed, projectId], pendingDeletes: [...state.pendingDeletes] }
}

// Newest last; adding a folder already listed moves it to the end rather than duplicating it.
export function addPendingDeletion(state: BookkeepingState, directory: string): BookkeepingState {
  if (directory === "") return state
  const next = [...state.pendingDeletes.filter((item) => item !== directory), directory]
  return {
    renamed: [...state.renamed],
    pendingDeletes: next.length > PENDING_DELETES_LIMIT ? next.slice(next.length - PENDING_DELETES_LIMIT) : next,
  }
}

export function clearPendingDeletion(state: BookkeepingState, directory: string): BookkeepingState {
  if (directory === "" || !state.pendingDeletes.includes(directory)) return state
  return { renamed: [...state.renamed], pendingDeletes: state.pendingDeletes.filter((item) => item !== directory) }
}

export interface Bookkeeping {
  renamedProjectIds(): string[]
  markRenamed(projectId: string): void
  pendingDeletes(): string[]
  addPendingDelete(directory: string): void
  clearPendingDelete(directory: string): void
}

// Every read normalizes the stored value, and every write stores only when the value really changed, so an
// idempotent call never rewrites the store.
export function createBookkeeping(ctx: StoresContext): Bookkeeping {
  const read = () => normalizeBookkeeping(ctx.stores.bookkeeping.value)
  const save = (state: BookkeepingState) => {
    const current = read()
    if (sameBookkeeping(current, state)) return
    ctx.stores.bookkeeping.set(state)
  }
  return {
    renamedProjectIds: () => read().renamed,
    markRenamed: (projectId) => save(addRenamedProject(read(), projectId)),
    pendingDeletes: () => read().pendingDeletes,
    addPendingDelete: (directory) => save(addPendingDeletion(read(), directory)),
    clearPendingDelete: (directory) => save(clearPendingDeletion(read(), directory)),
  }
}
