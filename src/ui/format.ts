// Display-only formatting helpers for the GUI: pure, no SDK and no host APIs, so they unit test
// under Node without a browser. They never read the clock or the filesystem: every value comes in
// as an argument, which keeps the output deterministic for a given input.

const ELLIPSIS: string = "..."

const DRIVE_ROOT: RegExp = /^[A-Za-z]:[\\/]/
const DRIVE_ONLY: RegExp = /^[A-Za-z]:/
const UNC_ROOT: RegExp = /^[\\/]{2}[^\\/]+[\\/]+[^\\/]+[\\/]?/

function isSeparator(char: string): boolean {
  return char === "\\" || char === "/"
}

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff
}

// Cuts at `count` without leaving a lone high surrogate at the end. May return one char less.
function cutStart(text: string, count: number): string {
  if (count <= 0) return ""
  if (count >= text.length) return text
  let end: number = count
  if (isHighSurrogate(text.charCodeAt(end - 1)) && isLowSurrogate(text.charCodeAt(end))) {
    end -= 1
  }
  return text.slice(0, end)
}

// Keeps the last `count` chars without leaving a lone low surrogate at the start.
function cutEnd(text: string, count: number): string {
  if (count <= 0) return ""
  if (count >= text.length) return text
  let start: number = text.length - count
  if (isHighSurrogate(text.charCodeAt(start - 1)) && isLowSurrogate(text.charCodeAt(start))) {
    start += 1
  }
  return text.slice(start)
}

function trimTrailingSeparators(text: string): string {
  let end: number = text.length
  while (end > 0 && isSeparator(text.charAt(end - 1))) end -= 1
  return text.slice(0, end)
}

// The part that must survive at the front: the drive root, the UNC server/share pair, or nothing
// for a relative path. Case is preserved exactly as the caller passed it in.
function rootPrefix(text: string): string {
  const drive: RegExpExecArray | null = DRIVE_ROOT.exec(text)
  if (drive) return drive[0]
  const unc: RegExpExecArray | null = UNC_ROOT.exec(text)
  if (unc) return unc[0]
  const driveOnly: RegExpExecArray | null = DRIVE_ONLY.exec(text)
  if (driveOnly) return driveOnly[0]
  return ""
}

function lastSeparatorIndex(text: string): number {
  for (let i = text.length - 1; i >= 0; i -= 1) {
    if (isSeparator(text.charAt(i))) return i
  }
  return -1
}

function normalizeMax(max: number): number {
  if (typeof max !== "number" || !Number.isFinite(max)) return 48
  const value: number = Math.floor(max)
  return value < 0 ? 0 : value
}

function fitEllipsisSuffix(root: string, tail: string, limit: number, separator = ""): string {
  const bodyRoom: number = limit - root.length - ELLIPSIS.length - separator.length
  if (bodyRoom >= 1) {
    const cut: string = cutEnd(tail, bodyRoom)
    if (cut.length > 0) return root + ELLIPSIS + separator + cut
  }
  const plainRoom: number = limit - ELLIPSIS.length
  if (plainRoom >= 1) {
    const whole: string = cutEnd(root + tail, plainRoom)
    if (whole.length > 0) return ELLIPSIS + whole
  }
  return cutStart(ELLIPSIS, limit)
}

/**
 * Shortens a filesystem path to at most `max` characters by eliding the middle, so the drive
 * letter (or UNC server/share) and the last segment stay readable, e.g.
 * `C:\Users\someone\Desktop\open-code-scratch-chat\Scratch Chat` becomes
 * `C:\Users\someone\Desktop\open-co...\Scratch Chat` at `max = 48`.
 *
 * The result never splits a surrogate pair (emoji stay whole) and never introduces doubled
 * separators. When `max` is too small to keep both ends, the tail wins; below the ellipsis width
 * the result is a prefix of `"..."`. Paths already short enough are returned unchanged.
 */
export function shortenPath(path: string, max = 48): string {
  const text: string = typeof path === "string" ? path : path === null || path === undefined ? "" : String(path)
  const limit: number = normalizeMax(max)
  if (text.length <= limit) return text
  if (limit <= ELLIPSIS.length) return cutStart(ELLIPSIS, limit)

  const root: string = rootPrefix(text)
  const body: string = trimTrailingSeparators(text.slice(root.length))
  const split: number = lastSeparatorIndex(body)

  if (split < 0) return fitEllipsisSuffix(root, body, limit)

  const head: string = trimTrailingSeparators(body.slice(0, split))
  const tail: string = body.slice(split + 1)
  const separator: string = body.charAt(split)
  const headRoom: number = limit - root.length - ELLIPSIS.length - separator.length - tail.length

  if (headRoom >= 1 && head.length > 0) {
    const cut: string = head.length <= headRoom ? head : cutStart(head, headRoom)
    const kept: string = trimTrailingSeparators(cut)
    if (kept.length > 0) return root + kept + ELLIPSIS + separator + tail
  }

  return fitEllipsisSuffix(root, tail, limit, separator)
}

function pad(value: number, width: number): string {
  const sign: string = value < 0 ? "-" : ""
  let text: string = String(Math.abs(value))
  while (text.length < width) text = "0" + text
  return sign + text
}

/**
 * Formats a millisecond timestamp as a local `YYYY-MM-DD HH:mm` string, the compact form used in
 * lists and dialogs. It reads the local calendar fields of `new Date(ms)` only, so the output is
 * deterministic for a given instant and time zone and needs no locale or date library.
 *
 * Returns `""` for anything that is not a finite number inside the `Date` range.
 */
export function formatTimestamp(ms: number): string {
  if (typeof ms !== "number" || !Number.isFinite(ms)) return ""
  const when: Date = new Date(ms)
  if (isNaN(when.getTime())) return ""
  return (
    pad(when.getFullYear(), 4) +
    "-" +
    pad(when.getMonth() + 1, 2) +
    "-" +
    pad(when.getDate(), 2) +
    " " +
    pad(when.getHours(), 2) +
    ":" +
    pad(when.getMinutes(), 2)
  )
}

/**
 * Renders an item count with its noun, e.g. `formatCount(1, "file", "files")` gives `"1 file"`
 * and `formatCount(3, "file", "files")` gives `"3 files"`. The singular form is used for exactly
 * one; every other value uses the plural (including zero).
 *
 * Fractions round down and negatives clamp to zero, so callers can pass raw sizes without
 * guarding them first.
 */
export function formatCount(count: number, singular: string, plural: string): string {
  const raw: number = typeof count === "number" ? count : Number.NaN
  let value: number = Number.isFinite(raw) ? Math.floor(raw) : 0
  if (value < 0) value = 0
  return value + " " + (value === 1 ? String(singular) : String(plural))
}
