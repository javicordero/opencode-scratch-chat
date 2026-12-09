import { isInsideRoot, samePath, slugify } from "../shared/paths.ts"
import type { SessionView } from "../shared/types.ts"

// Which conversation actions the palette offers right now: pure predicates over the routed
// session, the root and the user's switch. The UI supplies the services; this stays host-free.

function rootText(root: string | null | undefined): string {
  return typeof root === "string" && root !== "" ? root : ""
}

function directoryOf(session: SessionView | null | undefined): string | null {
  if (!session || typeof session !== "object") return null
  const directory: unknown = session.directory
  if (typeof directory !== "string" || directory === "") return null
  return directory
}

// Adopt moves a conversation that lives at the root itself into a fresh subfolder of it.
export function canAdopt(
  session: SessionView | null | undefined,
  root: string | null | undefined,
  showActions?: boolean,
): boolean {
  if (showActions === false) return false
  if (!session || typeof session !== "object" || session.busy === true) return false
  const directory: string | null = directoryOf(session)
  if (!directory) return false
  const base: string = rootText(root)
  return base !== "" && samePath(base, directory)
}

// Delete removes a conversation folder inside the root; the root itself is never a candidate.
export function canDelete(
  session: SessionView | null | undefined,
  root: string | null | undefined,
  showActions?: boolean,
): boolean {
  if (showActions === false) return false
  if (!session || typeof session !== "object") return false
  const directory: string | null = directoryOf(session)
  if (!directory) return false
  const base: string = rootText(root)
  return base !== "" && isInsideRoot(base, directory)
}

// Convert copies a conversation folder inside the root (never the root itself, which is Adopt's
// case) into a project of its own, and only while it is not working.
export function canConvert(
  session: SessionView | null | undefined,
  root: string | null | undefined,
): boolean {
  if (!session || typeof session !== "object" || session.busy === true) return false
  const directory: string | null = directoryOf(session)
  if (!directory) return false
  const base: string = rootText(root)
  return base !== "" && isInsideRoot(base, directory)
}

// What the convert dialog suggests as the new folder's name: the conversation's title as a slug,
// and the current folder's own leaf when there is no title to read.
export function suggestedName(
  session: SessionView | null | undefined,
  directory: string | null | undefined,
): string {
  const title: string =
    session && typeof session.title === "string" ? session.title.trim() : ""
  if (title !== "") return slugify(title)
  const parts: string[] = String(directory || "")
    .split(/[\\/]+/)
    .filter((part: string) => part.length > 0)
  return parts.length > 0 ? (parts[parts.length - 1] as string) : ""
}
