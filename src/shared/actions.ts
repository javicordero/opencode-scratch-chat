import { isInsideRoot, samePath, slugify } from "../shared/paths.ts"
import type { SessionView } from "../shared/types.ts"

// Which conversation action the palette offers right now: a pure predicate over the routed
// session and the root. The UI supplies the services; this stays host-free.

function rootText(root: string | null | undefined): string {
  return typeof root === "string" && root !== "" ? root : ""
}

function directoryOf(session: SessionView | null | undefined): string | null {
  if (!session || typeof session !== "object") return null
  const directory: unknown = session.directory
  if (typeof directory !== "string" || directory === "") return null
  return directory
}

// Convert gathers a conversation into a project of its own: the root conversation is moved out
// (there is nothing to copy it over), and a chat folder inside the root is copied so it keeps its
// scratch history. Both are the same user-facing action and share one dialog.
export function canConvert(
  session: SessionView | null | undefined,
  root: string | null | undefined,
): boolean {
  if (!session || typeof session !== "object" || session.busy === true) return false
  const directory: string | null = directoryOf(session)
  if (!directory) return false
  const base: string = rootText(root)
  if (base === "") return false
  return samePath(base, directory) || isInsideRoot(base, directory)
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
