import assert from "node:assert/strict"
import { test } from "node:test"
import {
  ensureRepository,
  findWorkTree,
  inspectDestination,
  overlapsRoot,
} from "../src/flows/destination.ts"
import { joinPath, parentPath } from "../src/shared/paths.ts"
import type { ScratchFsPort } from "../src/shared/types.ts"

// The destination policy on its own: no session, no dialog, an in-memory filesystem.

// Fixtures use the host's own path model, so parent walks and root checks mean the same on
// win32, darwin and linux.
const PLATFORM: "win32" | "darwin" | "linux" =
  process.platform === "win32" ? "win32" : process.platform === "darwin" ? "darwin" : "linux"
const BASE = PLATFORM === "win32" ? "C:\\Users\\someone\\AppData\\Local" : "/home/me/.local/share"
const WORK = PLATFORM === "win32" ? "C:\\Work" : "/Work"
const TARGET = joinPath(WORK, "mi-chat")

interface FsState {
  existing: Set<string>
  dirs: Set<string>
  nonEmpty: Set<string>
  gitInits: string[]
  gitOk: boolean
  gitThrows: boolean
}

function makeFs(init: Partial<FsState> = {}): { fs: ScratchFsPort; state: FsState } {
  const state: FsState = {
    existing: new Set<string>([WORK]),
    dirs: new Set<string>([WORK]),
    nonEmpty: new Set<string>(),
    gitInits: [],
    gitOk: true,
    gitThrows: false,
    ...init,
  }
  const fs: ScratchFsPort = {
    localAppData: async (): Promise<string> => BASE,
    exists: async (path: string): Promise<boolean> => state.existing.has(path),
    isDirectory: async (path: string): Promise<boolean> => state.dirs.has(path),
    isEmpty: async (path: string): Promise<boolean> =>
      state.dirs.has(path) && !state.nonEmpty.has(path),
    mkdirs: async (path: string): Promise<boolean> => {
      state.existing.add(path)
      state.dirs.add(path)
      return true
    },
    copyTree: async (): Promise<boolean> => true,
    removeTree: async (path: string): Promise<boolean> => {
      state.existing.delete(path)
      state.dirs.delete(path)
      return true
    },
    gitInit: async (path: string): Promise<boolean> => {
      state.gitInits.push(path)
      if (state.gitThrows) throw new Error("git is not installed")
      if (!state.gitOk) return false
      state.existing.add(joinPath(path, ".git"))
      state.nonEmpty.add(path)
      return true
    },
  }
  return { fs, state }
}

test("inspectDestination: a missing folder is free", async () => {
  const { fs } = makeFs()
  const result = await inspectDestination(fs, TARGET)
  assert.deepStrictEqual(result, { ok: true, value: { exists: false } })
})

test("inspectDestination: an existing empty folder is reused", async () => {
  const { fs } = makeFs({ existing: new Set([WORK, TARGET]), dirs: new Set([WORK, TARGET]) })
  const result = await inspectDestination(fs, TARGET)
  assert.deepStrictEqual(result, { ok: true, value: { exists: true } })
})

test("inspectDestination: a non-empty folder is target.exists", async () => {
  const { fs } = makeFs({
    existing: new Set([WORK, TARGET]),
    dirs: new Set([WORK, TARGET]),
    nonEmpty: new Set([TARGET]),
  })
  const result = await inspectDestination(fs, TARGET)
  assert.strictEqual(result.ok, false)
  if (result.ok) return
  assert.strictEqual(result.code, "target.exists")
  assert.strictEqual(result.detail, TARGET)
})

test("inspectDestination: a final destination that is a file is path.notDirectory", async () => {
  const { fs } = makeFs({ existing: new Set([WORK, TARGET]) })
  const result = await inspectDestination(fs, TARGET)
  assert.strictEqual(result.ok, false)
  if (result.ok) return
  assert.strictEqual(result.code, "path.notDirectory")
  assert.strictEqual(result.detail, TARGET)
})

test("findWorkTree: the nearest ancestor with a .git entry, or null", async () => {
  const outer = joinPath(WORK, "Repo")
  const inner = joinPath(outer, "team")
  const { fs } = makeFs({
    existing: new Set([outer, inner, joinPath(outer, ".git")]),
    dirs: new Set([outer, inner]),
  })
  assert.strictEqual(await findWorkTree(fs, inner), outer)
  assert.strictEqual(await findWorkTree(fs, WORK), null)
})

test("ensureRepository: initializes only outside a work tree", async () => {
  const inside = makeFs({
    existing: new Set([WORK, TARGET, joinPath(WORK, ".git")]),
    dirs: new Set([WORK, TARGET]),
  })
  const skipped = await ensureRepository(inside.fs, TARGET)
  assert.strictEqual(skipped.ok && skipped.value, "already")
  assert.deepStrictEqual(inside.state.gitInits, [], "a nested repository was initialized")

  const outside = makeFs({ existing: new Set([WORK, TARGET]), dirs: new Set([WORK, TARGET]) })
  const made = await ensureRepository(outside.fs, TARGET)
  assert.strictEqual(made.ok && made.value, "initialized")
  assert.deepStrictEqual(outside.state.gitInits, [TARGET])
})

test("ensureRepository: a false or thrown git call is git.failed", async () => {
  const refused = makeFs({ gitOk: false })
  const first = await ensureRepository(refused.fs, TARGET)
  assert.strictEqual(first.ok === false && first.code, "git.failed")

  const broken = makeFs({ gitThrows: true })
  const second = await ensureRepository(broken.fs, TARGET)
  assert.strictEqual(second.ok === false && second.code, "git.failed")
  assert.match(second.ok === false ? String(second.detail) : "", /git is not installed/)
})

test("overlapsRoot: the root, its children and its ancestors collide; a sibling does not", () => {
  const root = joinPath(WORK, "Scratch Chat")
  const parent = parentPath(root)
  const grandparent = parentPath(parent)
  assert.strictEqual(overlapsRoot(root, root), true)
  assert.strictEqual(overlapsRoot(root, joinPath(root, "chat")), true)
  assert.strictEqual(overlapsRoot(root, parent), true)
  assert.strictEqual(overlapsRoot(root, grandparent), true)
  assert.strictEqual(overlapsRoot(root, joinPath(grandparent, "Projects")), false)
  assert.strictEqual(overlapsRoot(root, joinPath(parent, "Other")), false)
})

test("overlapsRoot: \"/\" contains a POSIX project but not a Windows path", () => {
  const posix: boolean = PLATFORM !== "win32"
  // isInsideRoot("/", x) is true only on darwin/linux: win32 has no segment-less root.
  assert.strictEqual(overlapsRoot("/", "/home/me/project"), posix)
  // A written Windows path is not absolute on POSIX, and has no drive on win32 here either.
  assert.strictEqual(overlapsRoot("/", "C:\\project"), false)
})
