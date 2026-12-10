import { fail, ok, type Result } from "./result.ts"

// Pure path helpers: no host APIs, safe to unit test under Node.

export type PathPlatform = "win32" | "darwin" | "linux"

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

function isPathText(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== ""
}

export interface PathRules {
  readonly platform: PathPlatform
  readonly separator: string
  sameSegment(a: string, b: string): boolean
  splitSegments(path: string): string[]
  isInsideRoot(root: unknown, path: unknown): boolean
  samePath(a: unknown, b: unknown): boolean
  parentPath(path: unknown): string
  joinPath(dir: unknown, name: unknown): string
  validateDirectory(path: unknown): Result<string>
}

/**
 * Builds every platform-dependent helper for one platform. The host bindings below use it with
 * `process.platform`; tests use it to exercise win32, darwin and linux on any machine.
 */
export function createPathRules(platform: PathPlatform): PathRules {
  const isWindows: boolean = platform === "win32"
  const sep: string = isWindows ? "\\" : "/"
  // APFS (macOS default) is case-insensitive too, and compares NFC-normalised names.
  const foldsCase: boolean = isWindows || platform === "darwin"

  function normalizeSegment(value: string): string {
    const text: string = platform === "darwin" ? value.normalize("NFC") : value
    return foldsCase ? text.toLowerCase() : text
  }

  function sameSegment(a: string, b: string): boolean {
    return normalizeSegment(a) === normalizeSegment(b)
  }

  // Resolves "." and ".." without touching the filesystem. On Windows ".." never climbs above
  // the drive letter or the UNC server/share pair, which is where Windows stops too. POSIX only
  // has "/" as a root, so ".." clamps at the first segment and "//a" collapses to "/a".
  function splitSegments(path: string): string[] {
    const text: string = String(path)
    const parts: string[] = text.replace(/\\/g, "/").split("/")
    const root: number = isWindows
      ? /^[a-z]:$/i.test(parts[0] || "")
        ? 1
        : isTwoSlash(text)
          ? 2
          : 0
      : 0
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

  function isAbsolutePosix(text: string): boolean {
    return text.startsWith("/")
  }

  function isInsideRoot(root: unknown, path: unknown): boolean {
    if (!isPathText(root) || !isPathText(path)) return false
    const base: string[] = splitSegments(root)
    const target: string[] = splitSegments(path)
    if (base.length === 0) {
      // "/" has no segments, yet it contains every absolute POSIX path.
      if (isWindows) return false
      return isAbsolutePosix(String(root)) && isAbsolutePosix(String(path)) && target.length > 0
    }
    if (target.length <= base.length) return false
    for (let i = 0; i < base.length; i += 1) {
      if (!sameSegment(base[i] as string, target[i] as string)) return false
    }
    return true
  }

  function samePath(a: unknown, b: unknown): boolean {
    if (!isPathText(a) || !isPathText(b)) return false
    const left: string[] = splitSegments(a)
    const right: string[] = splitSegments(b)
    if (left.length === 0 || left.length !== right.length) return false
    for (let i = 0; i < left.length; i += 1) {
      if (!sameSegment(left[i] as string, right[i] as string)) return false
    }
    return true
  }

  // A written UNC path (\\server\share) is recognised on every host so Windows-style paths keep
  // their shape; "//share" is only UNC on Windows because POSIX collapses "//" to "/".
  function isUncText(text: string): boolean {
    return /^[\\]{2}/.test(text) || (isWindows && /^[/]{2}/.test(text))
  }

  /**
   * The folder that contains `path`, or "" when there is none (a drive root, a UNC share root, an
   * empty path). The separators written in `path` are kept, so a Windows path stays Windows.
   */
  function parentPath(path: unknown): string {
    if (!isPathText(path)) return ""
    const body: string = String(path).trim().replace(/[\\/]+$/, "")
    if (body === "") return ""
    const segments: string[] = body.replace(/\\/g, "/").split("/").filter((part) => part !== "")
    const drive: boolean = /^[a-z]:$/i.test(segments[0] ?? "")
    const unc: boolean = isUncText(body)
    const rootCount: number = drive ? 1 : unc ? 2 : 0
    if (segments.length <= rootCount) return ""

    const parent: string[] = segments.slice(0, -1)
    const sep: string = body.indexOf("\\") >= 0 || body.indexOf("/") < 0 ? "\\" : "/"
    // POSIX absolute paths keep their leading "/"; the same text is relative on Windows.
    if (!isWindows && body.startsWith("/")) {
      return "/" + parent.join(sep)
    }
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

  // The separator a base path asks for: Windows drive/UNC bases keep "\\", POSIX absolute
  // bases keep "/", and anything else uses the platform separator.
  function baseSeparator(base: string): string {
    if (/^[a-z]:/i.test(base) || /^\\\\/.test(base)) return "\\"
    if (base.startsWith("/")) return isWindows && base.startsWith("//") ? "\\" : "/"
    return sep
  }

  function joinPath(dir: unknown, name: unknown): string {
    const base: string = dir === null || dir === undefined ? "" : String(dir)
    const leaf: string = name === null || name === undefined ? "" : String(name)
    const trimmedBase: string = base.replace(/[\\/]+$/, "")
    const trimmedLeaf: string = leaf.replace(/^[\\/]+/, "")
    if (!trimmedLeaf) return trimmedBase || (base ? baseSeparator(base) : "")
    if (!trimmedBase) return base ? baseSeparator(base) + trimmedLeaf : trimmedLeaf
    return trimmedBase + baseSeparator(trimmedBase) + trimmedLeaf
  }

  function validateDirectory(path: unknown): Result<string> {
    if (typeof path !== "string" || path.trim() === "") {
      return fail("path.notAbsolute", "path is empty")
    }
    if (/[*?]/.test(path)) {
      return fail("path.notAbsolute", "path contains wildcards")
    }
    if (/[\u0000-\u001f]/.test(path)) {
      return fail("path.notAbsolute", "path contains control characters")
    }
    if (isWindows) {
      const drive: boolean = /^[a-z]:[\\/]/i.test(path)
      const unc: boolean = /^[\\/]{2}[^\\/]+[\\/]+[^\\/]+/.test(path)
      if (!drive && !unc) {
        return fail("path.notAbsolute", "path is not absolute")
      }
    } else if (!path.startsWith("/")) {
      return fail("path.notAbsolute", "path is not absolute")
    }
    return ok(path)
  }

  return {
    platform,
    separator: sep,
    sameSegment,
    splitSegments,
    isInsideRoot,
    samePath,
    parentPath,
    joinPath,
    validateDirectory,
  }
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

// One browser platform hint ("Win32", "MacIntel", "Linux x86_64", a user agent...) as a platform,
// or null when it names none. "darwin" is macOS's kernel name, so it is matched as Mac, not as Win.
function platformFromHint(hint: string | undefined): PathPlatform | null {
  if (typeof hint !== "string" || hint === "") return null
  const text: string = hint.toLowerCase()
  if (/windows|win32|win64|winnt|wow64/.test(text)) return "win32"
  if (/macintosh|mac os|macintel|macppc|darwin|iphone|ipad/.test(text)) return "darwin"
  if (/linux|x11|cros/.test(text)) return "linux"
  return null
}

// The platform the browser (the app's webview) reports, most specific hint first, or null when it
// reports none.
function detectNavigatorPlatform(): PathPlatform | null {
  if (typeof navigator === "undefined" || !navigator) return null
  const data = (navigator as Navigator & { userAgentData?: { readonly platform?: string } })
    .userAgentData
  const hints: (string | undefined)[] = [navigator.platform, data?.platform, navigator.userAgent]
  for (const hint of hints) {
    const platform: PathPlatform | null = platformFromHint(hint)
    if (platform !== null) return platform
  }
  return null
}

function detectPlatform(): PathPlatform {
  // The window of the desktop app has no `process`, but it runs on the same machine as the main
  // process: the browser's platform hint names the real host, so a Windows path is not read with
  // POSIX rules. POSIX only when nothing hints at the platform.
  if (typeof process !== "undefined" && process && process.platform) {
    const platform: string = process.platform
    if (platform === "win32") return "win32"
    if (platform === "darwin") return "darwin"
    return "linux"
  }
  return detectNavigatorPlatform() ?? "linux"
}

const HOST_RULES: PathRules = createPathRules(detectPlatform())

export const isInsideRoot: (root: unknown, path: unknown) => boolean = HOST_RULES.isInsideRoot
export const samePath: (a: unknown, b: unknown) => boolean = HOST_RULES.samePath
export const parentPath: (path: unknown) => string = HOST_RULES.parentPath
export const joinPath: (dir: unknown, name: unknown) => string = HOST_RULES.joinPath
export const validateDirectory: (path: unknown) => Result<string> = HOST_RULES.validateDirectory
