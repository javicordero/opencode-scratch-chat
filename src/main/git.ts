// `git init` for the main process. Spawned with separate argv and no shell, so the directory
// arrives intact as `cwd` even when it has spaces; a missing `git` rejects with its own output.

import { spawn } from "node:child_process"
import { requireAbsolute } from "./fs.ts"

/**
 * The argv `git init` runs with. A separate function keeps the pure part of the call testable.
 *
 * @returns The arguments, without the program.
 */
export function gitArgs(): readonly string[] {
  return ["init", "-b", "main"]
}

/**
 * Runs `git init` in `directory`. A directory that already holds a repository is success too:
 * `git init` re-initializes it in place and still exits 0, which is why the caller does not need to
 * check for `.git` first.
 *
 * @param directory - The absolute directory to initialize.
 * @returns True when git exited 0.
 * @throws When the path is not absolute, `git` cannot start, or git exits non-zero; the message
 *   carries git's combined stdout and stderr.
 */
export function gitInit(directory: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const cwd = requireAbsolute(directory, "path")
    const child = spawn("git", [...gitArgs()], {
      cwd,
      shell: false,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    })
    const output: string[] = []
    child.stdout.setEncoding("utf8")
    child.stderr.setEncoding("utf8")
    child.stdout.on("data", (chunk: string) => output.push(chunk))
    child.stderr.on("data", (chunk: string) => output.push(chunk))
    child.on("error", (cause) => {
      // ENOENT is the common case (git absent) and deserves its own words: the raw spawn error
      // ("spawn git ENOENT") says nothing about what to install or check.
      const missing = (cause as NodeJS.ErrnoException).code === "ENOENT"
      reject(
        new Error(
          missing
            ? "Git is not installed or not on PATH (git init in " + cwd + ")"
            : "git init could not start in " + cwd + ": " + cause.message,
        ),
      )
    })
    child.on("close", (code, signal) => {
      if (code === 0) {
        resolve(true)
        return
      }
      const detail = output.join("").trim()
      const status = code === null ? String(signal) : String(code)
      reject(new Error("git init exited " + status + " in " + cwd + (detail ? ": " + detail : "")))
    })
  })
}
