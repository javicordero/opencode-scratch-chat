// `git init` for the main process. Spawned with separate argv and no shell, so the directory
// arrives intact as `cwd` even when it has spaces. The executable is looked up in the usual
// per-OS install locations first (a GUI launch on macOS does not inherit the Homebrew PATH), every
// run is bounded by a timeout, and git is told never to prompt for input.

import { spawn } from "node:child_process"
import { constants } from "node:fs"
import fs from "node:fs/promises"
import path from "node:path"
import { requireAbsolute } from "./fs.ts"

/** How long one git command may run before it is killed. */
const GIT_TIMEOUT_MS = 15_000

/**
 * The argv `git init` runs with. A separate function keeps the pure part of the call testable.
 *
 * @returns The arguments, without the program.
 */
export function gitArgs(): readonly string[] {
  return ["init", "-b", "main"]
}

/**
 * The argv of the first half of the fallback for git older than 2.28, which has no `-b`: a plain
 * `git init`, then `gitHeadArgs()` to put HEAD on `main`.
 *
 * @returns The arguments, without the program.
 */
export function gitFallbackArgs(): readonly string[] {
  return ["init"]
}

/**
 * The argv that names the branch after a plain `git init`. `symbolic-ref` rewrites HEAD itself, so
 * it works on an unborn branch with no commit yet.
 *
 * @returns The arguments, without the program.
 */
export function gitHeadArgs(): readonly string[] {
  return ["symbolic-ref", "HEAD", "refs/heads/main"]
}

/**
 * The places `git` is normally installed on each platform, most specific first. Pure: the caller
 * supplies the platform and environment, so every OS can be tested from any OS.
 *
 * @param platform - A `process.platform` value.
 * @param env - The environment to read install roots from (Windows only).
 * @returns Absolute candidate paths; empty when the platform has no known location.
 */
export function gitCandidates(platform: NodeJS.Platform, env: NodeJS.ProcessEnv): readonly string[] {
  if (platform === "win32") {
    const candidates: string[] = []
    const programFiles = env.ProgramFiles
    if (programFiles !== undefined && programFiles.trim() !== "") {
      candidates.push(path.win32.join(programFiles, "Git", "cmd", "git.exe"))
    }
    const localAppData = env.LOCALAPPDATA
    if (localAppData !== undefined && localAppData.trim() !== "") {
      candidates.push(path.win32.join(localAppData, "Programs", "Git", "cmd", "git.exe"))
    }
    return candidates
  }
  if (platform === "darwin") return ["/opt/homebrew/bin/git", "/usr/local/bin/git", "/usr/bin/git"]
  if (platform === "linux") return ["/usr/bin/git", "/usr/local/bin/git"]
  return []
}

/**
 * Finds the git executable: the first existing candidate for this platform, else `"git"` so that
 * PATH still gets its chance (and a missing git fails with a helpful ENOENT message).
 *
 * @param platform - A `process.platform` value.
 * @param env - The environment to read install roots from (Windows only).
 * @returns An absolute path, or `"git"`.
 */
export async function resolveGit(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
): Promise<string> {
  const mode = platform === "win32" ? constants.F_OK : constants.X_OK
  for (const candidate of gitCandidates(platform, env)) {
    try {
      await fs.access(candidate, mode)
      return candidate
    } catch {
      // Not installed here; try the next standard location.
    }
  }
  return "git"
}

/**
 * Whether a failed `git init -b main` failed only because this git predates `-b` (2.28). Matching on
 * the unknown-option wording is deliberate: any other failure is reported as-is, never masked by
 * the fallback.
 *
 * @param output - git's combined stdout and stderr.
 * @returns True when the fallback should be attempted.
 */
export function gitInitNeedsFallback(output: string): boolean {
  return /unknown (?:switch|option)/i.test(output) || /unrecognized option/i.test(output)
}

/**
 * What to install when git is missing, per platform.
 *
 * @param platform - A `process.platform` value.
 * @returns A one-line hint.
 */
export function gitMissingHint(platform: NodeJS.Platform): string {
  if (platform === "win32") {
    return "Install Git with `winget install Git.Git` or from https://git-scm.com/download/win."
  }
  if (platform === "darwin") {
    return "Install Git with `xcode-select --install` (or `brew install git`)."
  }
  if (platform === "linux") {
    return "Install Git with your package manager, for example `apt install git`."
  }
  return "Install Git from https://git-scm.com."
}

/** One finished git invocation. */
interface GitRun {
  readonly code: number | null
  readonly signal: NodeJS.Signals | null
  readonly output: string
}

/**
 * Runs one git command in `cwd` with a timeout and no terminal prompt. Rejects only when the
 * process cannot start or times out; a non-zero exit is returned for the caller to interpret.
 */
function runGit(program: string, args: readonly string[], cwd: string, label: string): Promise<GitRun> {
  return new Promise((resolve, reject) => {
    const signal = AbortSignal.timeout(GIT_TIMEOUT_MS)
    let timedOut = false
    signal.addEventListener("abort", () => {
      timedOut = true
    }, { once: true })

    const child = spawn(program, [...args], {
      cwd,
      shell: false,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
      signal,
    })
    const output: string[] = []
    child.stdout.setEncoding("utf8")
    child.stderr.setEncoding("utf8")
    child.stdout.on("data", (chunk: string) => output.push(chunk))
    child.stderr.on("data", (chunk: string) => output.push(chunk))
    child.on("error", (cause: Error) => {
      if (timedOut || cause.name === "AbortError") {
        reject(new Error(label + " timed out in " + cwd))
        return
      }
      // ENOENT is the common case (git absent) and deserves its own words: the raw spawn error
      // ("spawn git ENOENT") says nothing about what to install or check.
      const missing = (cause as NodeJS.ErrnoException).code === "ENOENT"
      reject(
        new Error(
          missing
            ? "Git is not installed or not on PATH (" + label + " in " + cwd + "). " + gitMissingHint(process.platform)
            : label + " could not start in " + cwd + ": " + cause.message,
        ),
      )
    })
    child.on("close", (code, exitSignal) => {
      // The abort can land before or after 'close'; whichever arrives first carries the timeout.
      if (timedOut && code !== 0) {
        reject(new Error(label + " timed out in " + cwd))
        return
      }
      resolve({ code, signal: exitSignal, output: output.join("") })
    })
  })
}

/** The error for a git command that ran and exited non-zero. */
function gitFailure(run: GitRun, label: string, cwd: string): Error {
  const detail = run.output.trim()
  const status = run.code === null ? String(run.signal) : String(run.code)
  return new Error(label + " exited " + status + " in " + cwd + (detail ? ": " + detail : ""))
}

/**
 * Runs `git init` in `directory`. A directory that already holds a repository is success too:
 * `git init` re-initializes it in place and still exits 0, which is why the caller does not need to
 * check for `.git` first. On git older than 2.28 the `-b` form is retried as `git init` plus
 * `git symbolic-ref HEAD refs/heads/main`.
 *
 * @param directory - The absolute directory to initialize.
 * @returns True when git exited 0.
 * @throws When the path is not absolute, `git` cannot start, the command times out, or git exits
 *   non-zero; the message carries git's combined stdout and stderr.
 */
export async function gitInit(directory: string): Promise<boolean> {
  const cwd = requireAbsolute(directory, "path")
  const git = await resolveGit()

  const first = await runGit(git, gitArgs(), cwd, "git init")
  if (first.code === 0) return true
  if (!gitInitNeedsFallback(first.output)) throw gitFailure(first, "git init", cwd)

  const second = await runGit(git, gitFallbackArgs(), cwd, "git init")
  if (second.code !== 0) throw gitFailure(second, "git init", cwd)
  const head = await runGit(git, gitHeadArgs(), cwd, "git symbolic-ref")
  if (head.code !== 0) throw gitFailure(head, "git symbolic-ref", cwd)
  return true
}
