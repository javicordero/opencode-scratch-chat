// Disk access for the main process: plain `node:fs/promises` and no OpenCode SDK import, so every
// operation is a pure async function that the Ipc adapters in main.ts wrap and the tests call directly.
// Caller-supplied paths must be absolute; a relative one is a programming error and throws.

import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"

/**
 * Whether `target` is absolute under `platform`'s rules. `path.isAbsolute` cannot be used because it
 * follows the host: on Windows it also accepts drive-relative paths like `/foo` or `\foo`, which
 * are rooted at the current drive, not at a known location.
 *
 * Windows accepts a drive-absolute path (`C:\foo`, `C:/foo`) or a UNC path with a share
 * (`\\server\share`). POSIX accepts anything rooted at `/`.
 *
 * @param platform - The platform whose path rules apply.
 * @param target - The path to check.
 * @returns True when the path is absolute on that platform.
 */
function isAbsoluteOn(platform: NodeJS.Platform, target: string): boolean {
  if (platform === "win32") {
    return /^[A-Za-z]:[\\/]/.test(target) || /^[\\/]{2}[^\\/]+[\\/][^\\/]+/.test(target)
  }
  return target.startsWith("/")
}

/**
 * Checks that a caller-supplied path is absolute and returns it. The plugin only ever works with
 * absolute locations, so a relative path throws instead of resolving against an unexpected cwd.
 * Absoluteness is judged by the running platform's rules, so on Windows `/foo` and `C:foo` are
 * rejected (they are drive-relative) while `C:\foo` and `\\server\share\foo` pass.
 *
 * @param target - The path to check.
 * @param label - The input name, for the error message.
 * @returns The path unchanged.
 */
export function requireAbsolute(target: string, label: string): string {
  if (target.trim() === "") {
    throw new TypeError(label + " must be a non-empty path")
  }
  if (!isAbsoluteOn(process.platform, target)) {
    throw new TypeError(label + " must be an absolute path: " + target)
  }
  return target
}

/**
 * Resolves the per-user data directory for `platform` from an injected environment and home, so
 * every OS branch is testable from any machine.
 *
 * - Windows: `LOCALAPPDATA` when it is a non-empty absolute path, else `<home>/AppData/Local`.
 * - macOS: `<home>/Library/Application Support`.
 * - Linux and other POSIX systems: `XDG_DATA_HOME` when it is a non-empty absolute path (a
 *   relative one is ignored, as the XDG spec requires), else `<home>/.local/share`.
 *
 * Empty or whitespace-only environment values are ignored. Throws only when neither the
 * environment nor the home directory can provide a root.
 *
 * @param platform - The platform whose path rules and defaults apply.
 * @param env - The environment to read (normally `process.env`).
 * @param home - The user's home directory (normally `os.homedir()`).
 * @returns An absolute directory path.
 */
export function localAppDataFor(
  platform: NodeJS.Platform,
  env: Record<string, string | undefined>,
  home: string,
): string {
  const join = platform === "win32" ? path.win32.join : path.posix.join
  const fromEnv = (name: string): string | undefined => {
    const value = env[name]?.trim()
    if (value === undefined || value === "") return undefined
    return isAbsoluteOn(platform, value) ? value : undefined
  }

  if (platform === "win32") {
    const local = fromEnv("LOCALAPPDATA")
    if (local !== undefined) return local
    if (home.trim() !== "") return join(home, "AppData", "Local")
  } else if (platform === "darwin") {
    if (home.trim() !== "") return join(home, "Library", "Application Support")
  } else {
    const xdg = fromEnv("XDG_DATA_HOME")
    if (xdg !== undefined) return xdg
    if (home.trim() !== "") return join(home, ".local", "share")
  }

  throw new Error(
    "localAppData: cannot resolve a data directory on " +
      platform +
      ": the home directory is empty and no absolute LOCALAPPDATA/XDG_DATA_HOME is set",
  )
}

/**
 * `localAppDataFor` for the running process: the base of the default "Scratch Chat" root.
 *
 * @returns An absolute directory path.
 */
export function localAppData(): string {
  return localAppDataFor(process.platform, process.env, os.homedir())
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
 * Whether `target` is an existing directory with no entries. A file, a missing path or an
 * unreadable one reads as false: only a folder that can hold a copy is "empty".
 *
 * @param target - An absolute path.
 * @returns True for an empty directory.
 */
export async function isEmpty(target: string): Promise<boolean> {
  const dir = requireAbsolute(target, "path")
  try {
    if (!(await fs.stat(dir)).isDirectory()) return false
    return (await fs.readdir(dir)).length === 0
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
 * Copies a directory tree. A missing destination is created; an existing one is reused only when
 * it is an empty directory, and even then nothing already there is overwritten (`force: false`):
 * a file that appears between the check and the copy is skipped, never replaced, so a converted
 * chat never lands on files the user already has.
 *
 * @param from - The absolute source directory.
 * @param to - The absolute destination; missing, or an empty directory.
 * @returns True once the copy finished.
 * @throws When the source is not a directory, the destination is a file or is not empty, or the
 *   copy fails.
 */
export async function copyTree(from: string, to: string): Promise<boolean> {
  const source = requireAbsolute(from, "from")
  const destination = requireAbsolute(to, "to")
  if (!(await isDirectory(source))) {
    throw new Error("copyTree: source is not a directory: " + source)
  }
  if (await exists(destination)) {
    if (!(await isDirectory(destination))) {
      throw new Error("copyTree: destination is not a directory: " + destination)
    }
    if ((await fs.readdir(destination)).length > 0) {
      throw new Error("copyTree: destination already exists: " + destination)
    }
  }
  await fs.cp(source, destination, { recursive: true, force: false, errorOnExist: false })
  return true
}

/**
 * Deletes `target` recursively; a missing path is success. Refuses a filesystem root (`C:\`, `/`),
 * which the plugin never owns and could never intend to delete. The check runs on the resolved
 * path, so spellings like `C:\Users\..\..`, `//` or `/./` are refused too, and on Windows it is
 * case-insensitive. Deletes retry briefly, because antivirus and read-only files on Windows can
 * hold a path for a moment (`EPERM`/`EBUSY`).
 *
 * @param target - An absolute path.
 * @returns True once nothing is left there.
 * @throws For a filesystem root, or when the delete fails (a locked file, for example).
 */
export async function removeTree(target: string): Promise<boolean> {
  const dir = requireAbsolute(target, "path")
  const resolved = path.resolve(dir)
  const root = path.parse(resolved).root
  const atRoot =
    resolved === root ||
    (process.platform === "win32" && resolved.toLowerCase() === root.toLowerCase())
  if (atRoot) {
    throw new Error("removeTree: refusing to remove a filesystem root: " + dir)
  }
  await fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  return true
}
