import { fail, ok, type Result } from "./result.ts"

// Pure path helpers: no host APIs, safe to unit test under Node.

const PLATFORM: string =
  typeof process !== "undefined" && process && process.platform ? process.platform : "win32"
const IS_WIN: boolean = PLATFORM === "win32"
const SEP: string = IS_WIN ? "\\" : "/"

export const RESERVED_WORDS: readonly string[] = (function (): readonly string[] {
  const words: string[] = ["CON", "PRN", "AUX", "NUL"]
  for (let i = 1; i <= 9; i += 1) {
    words.push("COM" + i)
    words.push("LPT" + i)
  }
  return Object.freeze(words)
})()

const RESERVED_SET: ReadonlySet<string> = new Set(RESERVED_WORDS)

const ILLEGAL_NAME_CHARS: RegExp = /[<>:"/\\|?*%\u0000-\u001f\u007f]/

function pad(value: number, width: number): string {
  let text = String(value)
  while (text.length < width) text = "0" + text
  return text
}

export function slugify(text: unknown): string {
  const source: string = text === null || text === undefined ? "" : String(text)
  const slug: string = source
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "")
  return slug || "chat"
}

function takenFolders(taken: unknown): Set<string> {
  const set: Set<string> = new Set()
  if (!Array.isArray(taken)) return set
  for (let i = 0; i < taken.length; i += 1) {
    const entry: unknown = taken[i]
    if (typeof entry !== "string" || !entry) continue
    const parts: string[] = entry.replace(/\\/g, "/").replace(/\/+$/, "").split("/")
    const name: string | undefined = parts[parts.length - 1]
    if (name) set.add(name.toLowerCase())
  }
  return set
}

export function workspaceName(dateMs: unknown, title: unknown, taken?: unknown): string {
  let when: Date = new Date()
  if (typeof dateMs === "number" && isFinite(dateMs)) {
    when = new Date(dateMs)
  } else if (dateMs instanceof Date) {
    when = dateMs
  }
  if (!(when instanceof Date) || isNaN(when.getTime())) when = new Date()

  const day: string =
    pad(when.getFullYear(), 4) + "-" + pad(when.getMonth() + 1, 2) + "-" + pad(when.getDate(), 2)
  const base: string = day + "-" + slugify(title)

  const used: Set<string> = takenFolders(taken)
  if (!used.has(base.toLowerCase())) return base
  for (let n = 2; n < 1000; n += 1) {
    const candidate: string = base + "-" + n
    if (!used.has(candidate.toLowerCase())) return candidate
  }
  return base + "-999"
}

function isTwoSlash(text: string): boolean {
  return /^[\\/]{2}/.test(text)
}

// Resolves "." and ".." without touching the filesystem. ".." never climbs above the
// drive letter or the UNC server/share pair, which is where Windows stops too.
function splitSegments(path: string): string[] {
  const text: string = String(path)
  const parts: string[] = text.replace(/\\/g, "/").split("/")
  const root: number = /^[a-z]:$/i.test(parts[0] || "") ? 1 : isTwoSlash(text) ? 2 : 0
  const out: string[] = []
  for (let i = 0; i < parts.length; i += 1) {
    const part: string = parts[i] as string
    if (part === "" || part === ".") continue
    if (part === "..") {
      if (out.length > root) out.pop()
      continue
    }
    out.push(part)
  }
  return out
}

function sameSegment(a: string, b: string): boolean {
  return IS_WIN ? a.toLowerCase() === b.toLowerCase() : a === b
}

function isPathText(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== ""
}

export function isInsideRoot(root: unknown, path: unknown): boolean {
  if (!isPathText(root) || !isPathText(path)) return false
  const base: string[] = splitSegments(root)
  const target: string[] = splitSegments(path)
  if (base.length === 0 || target.length <= base.length) return false
  for (let i = 0; i < base.length; i += 1) {
    if (!sameSegment(base[i] as string, target[i] as string)) return false
  }
  return true
}

export function samePath(a: unknown, b: unknown): boolean {
  if (!isPathText(a) || !isPathText(b)) return false
  const left: string[] = splitSegments(a)
  const right: string[] = splitSegments(b)
  if (left.length === 0 || left.length !== right.length) return false
  for (let i = 0; i < left.length; i += 1) {
    if (!sameSegment(left[i] as string, right[i] as string)) return false
  }
  return true
}

/**
 * The folder that contains `path`, or "" when there is none (a drive root, a UNC share root, an
 * empty path). The separators written in `path` are kept, so a Windows path stays Windows.
 */
export function parentPath(path: unknown): string {
  if (!isPathText(path)) return ""
  const body = String(path).trim().replace(/[\\/]+$/, "")
  if (body === "") return ""
  const segments: string[] = body.replace(/\\/g, "/").split("/").filter((part) => part !== "")
  const drive: boolean = /^[a-z]:$/i.test(segments[0] ?? "")
  const unc: boolean = isTwoSlash(body)
  const rootCount: number = drive ? 1 : unc ? 2 : 0
  if (segments.length <= rootCount) return ""

  const parent: string[] = segments.slice(0, -1)
  const sep: string = body.indexOf("\\") >= 0 || body.indexOf("/") < 0 ? "\\" : "/"
  if (drive) {
    const rest: string = parent.slice(1).join(sep)
    return rest === "" ? (parent[0] as string) + sep : (parent[0] as string) + sep + rest
  }
  if (unc) {
    const lead: string = sep === "/" ? "//" : "\\\\"
    const share: string = lead + parent[0] + sep + parent[1]
    const rest: string = parent.slice(2).join(sep)
    return rest === "" ? share : share + sep + rest
  }
  return parent.join(sep)
}

export function joinPath(dir: unknown, name: unknown): string {
  const base: string = dir === null || dir === undefined ? "" : String(dir)
  const leaf: string = name === null || name === undefined ? "" : String(name)
  const trimmedBase: string = base.replace(/[\\/]+$/, "")
  const trimmedLeaf: string = leaf.replace(/^[\\/]+/, "")
  if (!trimmedLeaf) return trimmedBase || (base ? SEP : "")
  if (!trimmedBase) {
    return /^[\\/]+$/.test(base) ? SEP + trimmedLeaf : trimmedLeaf
  }
  return trimmedBase + SEP + trimmedLeaf
}

export function validateName(name: unknown): Result<string> {
  if (typeof name !== "string") {
    return fail("name.empty", "name is not a string")
  }
  if (name.trim() === "") {
    return fail("name.empty", "name is empty")
  }
  if (name.length > 64) {
    return fail("name.tooLong", name.length + " chars")
  }
  if (ILLEGAL_NAME_CHARS.test(name)) {
    return fail("name.illegalChars", name)
  }
  if (/[ .]$/.test(name)) {
    return fail("name.trailingDotSpace", name)
  }
  const stem: string = (name.split(".")[0] as string).trim().toUpperCase()
  if (RESERVED_SET.has(stem)) {
    return fail("name.reservedWord", name)
  }
  return ok(name)
}

export function validateDirectory(path: unknown): Result<string> {
  if (typeof path !== "string" || path.trim() === "") {
    return fail("path.notAbsolute", "path is empty")
  }
  if (/[*?]/.test(path)) {
    return fail("path.notAbsolute", "path contains wildcards")
  }
  if (/[\u0000-\u001f]/.test(path)) {
    return fail("path.notAbsolute", "path contains control characters")
  }
  const drive: boolean = /^[a-z]:[\\/]/i.test(path)
  const unc: boolean = /^[\\/]{2}[^\\/]+[\\/]+[^\\/]+/.test(path)
  if (!drive && !unc) {
    return fail("path.notAbsolute", "path is not absolute")
  }
  return ok(path)
}
