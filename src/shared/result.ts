export type Result<T> = { ok: true; value: T } | { ok: false; code: string; detail?: string }

export function ok<T>(value: T): Result<T> {
  return { ok: true, value }
}

export function fail(code: string, detail?: string): Result<never> {
  return detail === undefined ? { ok: false, code } : { ok: false, code, detail }
}
