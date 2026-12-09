// Disk access for the main process: plain `node:fs/promises` and no OpenCode SDK import, so every
// operation is a pure async function that the Ipc adapters in main.ts wrap and the tests call directly.
// Caller-supplied paths must be absolute; a relative one is a programming error and throws.

import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"

/**
 * Checks that a caller-supplied path is absolute and returns it. The plugin only ever works with
 * absolute locations, so a relative path throws instead of resolving against an unexpected cwd.
 *
 * @param target - The path to check.
 * @param label - The input name, for the error message.
 * @returns The path unchanged.
 */
export function requireAbsolute(target: string, label: string): string {
  if (target.trim() === "") {
    throw new TypeError(label + " must be a non-empty path")
  }
  if (!path.isAbsolute(target)) {
    throw new TypeError(label + " must be an absolute path: " + target)
  }
  return target
}

/**
 * `%LOCALAPPDATA%`, the base of the default "Scratch Chat" root. Windows normally sets it, but a
 * stripped environment does not, so it falls back to `<home>/AppData/Local` (documented fallback).
 * On other platforms there is no such directory: rather than guessing one, it throws.
 *
 * @returns An absolute directory path.
 */
export function localAppData(): string {
  const fromEnv = process.env.LOCALAPPDATA
  if (fromEnv !== undefined && fromEnv.trim() !== "") return path.resolve(fromEnv)
  if (process.platform !== "win32") {
    throw new Error("LOCALAPPDATA is not set and this platform has no AppData/Local directory")
  }
  return path.join(os.homedir(), "AppData", "Local")
}

/**
 * Whether anything exists at `target`. Anything the OS cannot stat (missing path, no permission)
 * reads as absent rather than failing the caller.
 *
 * @param target - An absolute path.
 * @returns True when a file or directory is there.
 */
export async function exists(target: string): Promise<boolean> {
  const file = requireAbsolute(target, "path")
  try {
    await fs.stat(file)
  } catch {
    return false
  }
  return true
}

/**
 * Whether `target` is a directory. A file, a missing path or an unreadable one reads as false.
 *
 * @param target - An absolute path.
 * @returns True for a directory.
 */
export async function isDirectory(target: string): Promise<boolean> {
  const dir = requireAbsolute(target, "path")
  try {
    return (await fs.stat(dir)).isDirectory()
  } catch {
    return false
  }
}

/**
 * Creates `target` and every missing parent, idempotently.
 *
 * @param target - An absolute directory path.
 * @returns True once the directory exists.
 * @throws When a file occupies the path, or the directory cannot be created.
 */
export async function mkdirs(target: string): Promise<boolean> {
  const dir = requireAbsolute(target, "path")
  await fs.mkdir(dir, { recursive: true })
  if (!(await isDirectory(dir))) {
    throw new Error("mkdirs: " + dir + " is not a directory")
  }
  return true
}

/**
 * Copies a directory tree, refusing to write over an existing destination: with `force: false` and
 * `errorOnExist: true`, a destination that appears between the check and the copy also fails instead
 * of merging, so a converted chat never lands on files the user already has.
 *
 * @param from - The absolute source directory.
 * @param to - The absolute destination; it must not exist yet.
 * @returns True once the copy finished.
 * @throws When the source is not a directory, the destination exists, or the copy fails.
 */
export async function copyTree(from: string, to: string): Promise<boolean> {
  const source = requireAbsolute(from, "from")
  const destination = requireAbsolute(to, "to")
  if (!(await isDirectory(source))) {
    throw new Error("copyTree: source is not a directory: " + source)
  }
  if (await exists(destination)) {
    throw new Error("copyTree: destination already exists: " + destination)
  }
  await fs.cp(source, destination, { recursive: true, errorOnExist: true, force: false })
  return true
}

/**
 * Deletes `target` recursively; a missing path is success. Refuses a filesystem root (`C:\`, `/`),
 * which the plugin never owns and could never intend to delete.
 *
 * @param target - An absolute path.
 * @returns True once nothing is left there.
 * @throws For a filesystem root, or when the delete fails (a locked file, for example).
 */
export async function removeTree(target: string): Promise<boolean> {
  const dir = requireAbsolute(target, "path")
  if (path.parse(dir).root === dir) {
    throw new Error("removeTree: refusing to remove a filesystem root: " + dir)
  }
  await fs.rm(dir, { recursive: true, force: true })
  return true
}
/**
 * Deletes a tree only when it really lives inside `root`: the guard used by the rollback of a
 * conversion, where the destination must never point outside the workspace.
 *
 * Containment is decided on `fs.realpath` of both paths, so a symlink or a Windows junction that
 * resolves outside the root is refused even when its name sits inside it. The delete that follows
 * uses the ORIGINAL `path`, never the resolved one: a junction is removed as a link, and whatever it
 * points at survives. A root that does not exist reads as false (containment is unknowable); a
 * target that does not exist reads as true, since there is nothing to delete.
 *
 * @param target - The absolute path to delete.
 * @param root - The absolute directory that must strictly contain it.
 * @returns True when the path was deleted, or was already gone; false when the guard refused.
 * @throws When either path is not absolute, or the delete itself fails.
 */
export async function removeTreeChecked(target: string, root: string): Promise<boolean> {
  const dir = requireAbsolute(target, "path")
  const base = await realPathOrUndefined(requireAbsolute(root, "root"))
  if (base === undefined) return false
  const real = await realPathOrUndefined(dir)
  if (real === undefined) return true
  if (!isStrictlyInside(base, real)) return false
  await fs.rm(dir, { recursive: true, force: true })
  return true
}

async function realPathOrUndefined(target: string): Promise<string | undefined> {
  try {
    return await fs.realpath(target)
  } catch {
    return undefined
  }
}

// Compares resolved paths by segment, so "C:\Root2" is not inside "C:\Root". Windows folds case
// and either separator may end a path; the platform separator of the real paths is what joins them.
function isStrictlyInside(root: string, target: string): boolean {
  const key = (value: string) => {
    const trimmed = value.replace(/[\\/]+$/, "")
    return process.platform === "win32" ? trimmed.toLowerCase() : trimmed
  }
  const base = key(root)
  const leaf = key(target)
  return leaf.length > base.length && leaf.startsWith(base + path.sep)
}
