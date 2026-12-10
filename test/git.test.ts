import assert from "node:assert/strict"
import { test } from "node:test"
import {
  gitArgs,
  gitCandidates,
  gitFallbackArgs,
  gitHeadArgs,
  gitInitNeedsFallback,
  gitMissingHint,
} from "../src/main/git.ts"

// Pure helpers only: the process-running part (timeout, spawn, fallback) is exercised by
// test/main-fs.test.ts, which needs a real git.

const WINDOWS_ENV = {
  ProgramFiles: "C:\\Program Files",
  LOCALAPPDATA: "C:\\Users\\me\\AppData\\Local",
}

// --- gitCandidates ---------------------------------------------------------

test("gitCandidates: Windows uses the standard Git for Windows locations", () => {
  assert.deepEqual([...gitCandidates("win32", WINDOWS_ENV)], [
    "C:\\Program Files\\Git\\cmd\\git.exe",
    "C:\\Users\\me\\AppData\\Local\\Programs\\Git\\cmd\\git.exe",
  ])
})

test("gitCandidates: Windows skips install roots the environment does not define", () => {
  assert.deepEqual([...gitCandidates("win32", {})], [])
  assert.deepEqual([...gitCandidates("win32", { ProgramFiles: "" })], [])
  assert.deepEqual([...gitCandidates("win32", { LOCALAPPDATA: "C:\\Users\\me\\AppData\\Local" })], [
    "C:\\Users\\me\\AppData\\Local\\Programs\\Git\\cmd\\git.exe",
  ])
})

test("gitCandidates: macOS checks Homebrew (both prefixes) before /usr/bin", () => {
  assert.deepEqual([...gitCandidates("darwin", {})], [
    "/opt/homebrew/bin/git",
    "/usr/local/bin/git",
    "/usr/bin/git",
  ])
})

test("gitCandidates: Linux checks the system locations", () => {
  assert.deepEqual([...gitCandidates("linux", {})], ["/usr/bin/git", "/usr/local/bin/git"])
})

test("gitCandidates: an unknown platform has no known location and falls back to PATH", () => {
  assert.deepEqual([...gitCandidates("freebsd", {})], [])
})

// --- args ------------------------------------------------------------------

test("gitArgs: names the main branch directly", () => {
  assert.deepEqual([...gitArgs()], ["init", "-b", "main"])
})

test("gitFallbackArgs and gitHeadArgs: the old-git path to main", () => {
  assert.deepEqual([...gitFallbackArgs()], ["init"])
  assert.deepEqual([...gitHeadArgs()], ["symbolic-ref", "HEAD", "refs/heads/main"])
})

// --- gitInitNeedsFallback --------------------------------------------------

test("gitInitNeedsFallback: only unknown-option failures trigger the fallback", () => {
  assert.strictEqual(gitInitNeedsFallback("error: unknown switch \`b'\nusage: git init"), true)
  assert.strictEqual(gitInitNeedsFallback("error: unknown option \`b'"), true)
  assert.strictEqual(gitInitNeedsFallback("error: unrecognized option '--initial-branch'"), true)
  assert.strictEqual(gitInitNeedsFallback("fatal: cannot chdir to 'x': No such file or directory"), false)
  assert.strictEqual(gitInitNeedsFallback("fatal: not a git repository"), false)
  assert.strictEqual(gitInitNeedsFallback(""), false)
})

// --- gitMissingHint --------------------------------------------------------

test("gitMissingHint: one install command per platform", () => {
  assert.match(gitMissingHint("win32"), /winget install Git\.Git/)
  assert.match(gitMissingHint("darwin"), /xcode-select --install/)
  assert.match(gitMissingHint("linux"), /apt install git/)
  assert.match(gitMissingHint("freebsd"), /git-scm\.com/)
})
