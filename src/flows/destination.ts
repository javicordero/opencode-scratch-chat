import { isInsideRoot, joinPath, parentPath, samePath } from "../shared/paths.ts"
import { fail, ok, type Result } from "../shared/result.ts"
import type { ScratchFsPort } from "../shared/types.ts"

// The destination policy both halves of Convert share: the copy variant (convert.ts) and the
// move variant (workspaces.adopt), so one dialog cannot behave two ways depending on where the
// conversation happens to live.
//
// - An existing destination is reused only when it is an empty folder; a non-empty one is
//   refused with target.exists (nothing is ever overwritten or merged over user files).
// - A repository is created only when the destination is not already inside a Git work tree:
//   a nested repository would split the project the outer one already owns.
// - Rollback: a reused folder is never removed. Before session.move, a failed git init removes
//   the folder only when this call created it; a failed copy leaves what it wrote (the flow
//   cannot tell its partial copy from a folder that appeared meanwhile). Once session.move was
//   asked, nothing is removed: the server may already point at the folder even when the answer is
//   lost, and a retry with the same name is refused by target.exists with its own message instead
//   of silently reusing a folder that may belong to the moved session.

/**
 * Whether a destination collides with the scratch root in either direction: the root itself, a
 * folder under it, or an ancestor that would wrap it. The three cases would all keep the
 * conversation in (or put it above) the root's project, so both variants reject them alike.
 *
 * @param root - The scratch root.
 * @param target - The absolute final folder (parent + name).
 */
export function overlapsRoot(root: string, target: string): boolean {
  return samePath(root, target) || isInsideRoot(root, target) || isInsideRoot(target, root)
}

/** What is already at the destination folder. */
export interface DestinationState {
  /** The folder exists (and is empty): the caller reuses it and must never delete it. */
  readonly exists: boolean
}

/**
 * Checks the destination before anything is copied or moved: missing is free, an existing empty
 * folder is reusable, anything else is an error the dialog paints on the name field.
 *
 * @param fs - The filesystem port.
 * @param target - The absolute final folder (parent + name).
 */
export async function inspectDestination(
  fs: ScratchFsPort,
  target: string,
): Promise<Result<DestinationState>> {
  if (!(await fs.exists(target))) return ok({ exists: false })
  if (!(await fs.isDirectory(target))) return fail("path.notDirectory", target)
  if (!(await fs.isEmpty(target))) return fail("target.exists", target)
  return ok({ exists: true })
}

/**
 * The closest ancestor of `directory` (itself included) that holds a `.git` entry, or null when
 * there is none. A worktree's `.git` is a file, so existence is enough; the walk stops at the
 * drive or share root, which has no parent.
 *
 * @param fs - The filesystem port.
 * @param directory - An absolute directory.
 */
export async function findWorkTree(
  fs: ScratchFsPort,
  directory: string,
): Promise<string | null> {
  let current: string = directory
  while (current !== "") {
    if (await fs.exists(joinPath(current, ".git"))) return current
    current = parentPath(current)
  }
  return null
}

/**
 * Gives `directory` a repository unless it already belongs to one: no nested `git init` when an
 * ancestor owns a work tree, a fresh repository otherwise. A thrown git call becomes git.failed.
 *
 * @param fs - The filesystem port.
 * @param directory - The absolute folder that will hold the project.
 */
export async function ensureRepository(
  fs: ScratchFsPort,
  directory: string,
): Promise<Result<"initialized" | "already">> {
  if ((await findWorkTree(fs, directory)) !== null) return ok("already")
  try {
    if (await fs.gitInit(directory)) return ok("initialized")
    return fail("git.failed", directory)
  } catch (cause) {
    return fail("git.failed", cause instanceof Error ? cause.message : String(cause))
  }
}
