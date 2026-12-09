import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { after, before, test } from "node:test"
import { copyTree, exists, isDirectory, localAppData, mkdirs, removeTree, removeTreeChecked } from "../src/main/fs.ts"
import { gitArgs, gitInit } from "../src/main/git.ts"

// Every test works inside one private temp folder, removed when the file finishes.
let sandbox: string

before(async () => {
  sandbox = await fs.mkdtemp(path.join(os.tmpdir(), "scratch-fs-"))
})

after(async () => {
  if (sandbox) await fs.rm(sandbox, { recursive: true, force: true })
})

function at(name: string): string {
  return path.join(sandbox, name)
}

function gitAvailable(): boolean {
  const probe = spawnSync("git", ["--version"], { encoding: "utf8" })
  return probe.status === 0
}

test("localAppData: absolute path, with the documented fallback", () => {
  assert.ok(path.isAbsolute(localAppData()), localAppData())

  const saved = process.env.LOCALAPPDATA
  delete process.env.LOCALAPPDATA
  try {
    if (process.platform === "win32") {
      assert.strictEqual(localAppData(), path.join(os.homedir(), "AppData", "Local"))
    } else {
      assert.throws(() => localAppData(), /LOCALAPPDATA/)
    }
  } finally {
    if (saved !== undefined) process.env.LOCALAPPDATA = saved
  }
})

test("mkdirs: creates missing parents and is idempotent", async () => {
  const deep = at(path.join("nested", "a", "b", "c"))
  assert.strictEqual(await mkdirs(deep), true)
  assert.strictEqual(await isDirectory(deep), true)
  assert.strictEqual(await mkdirs(deep), true)

  const file = at("plain.txt")
  await fs.writeFile(file, "x")
  await assert.rejects(mkdirs(file), /not a directory|EEXIST/)
})

test("exists and isDirectory: missing, file and folder", async () => {
  const file = at("exists.txt")
  await fs.writeFile(file, "x")
  assert.strictEqual(await exists(file), true)
  assert.strictEqual(await exists(at("missing")), false)
  assert.strictEqual(await isDirectory(file), false)
  assert.strictEqual(await isDirectory(at("missing")), false)

  const dir = at("exists-dir")
  await mkdirs(dir)
  assert.strictEqual(await isDirectory(dir), true)
  assert.strictEqual(await exists(dir), true)
})

test("copyTree: copies a nested tree without overwriting a destination", async () => {
  const from = at("copy-from")
  const to = at("copy-to")
  await fs.mkdir(path.join(from, "sub", "deep"), { recursive: true })
  await fs.writeFile(path.join(from, "top.txt"), "top")
  await fs.writeFile(path.join(from, "sub", "mid.txt"), "mid")
  await fs.writeFile(path.join(from, "sub", "deep", "leaf.txt"), "leaf")

  assert.strictEqual(await copyTree(from, to), true)
  assert.strictEqual(await fs.readFile(path.join(to, "top.txt"), "utf8"), "top")
  assert.strictEqual(await fs.readFile(path.join(to, "sub", "mid.txt"), "utf8"), "mid")
  assert.strictEqual(await fs.readFile(path.join(to, "sub", "deep", "leaf.txt"), "utf8"), "leaf")

  // A second copy onto the same destination must fail and leave it untouched.
  await fs.writeFile(path.join(from, "top.txt"), "changed")
  await assert.rejects(copyTree(from, to), /already exists|EEXIST/)
  assert.strictEqual(await fs.readFile(path.join(to, "top.txt"), "utf8"), "top")

  await assert.rejects(copyTree(at("copy-missing"), to), /source is not a directory/)
})

test("removeTree: deletes a tree, ignores a missing path and the drive root", async () => {
  const dir = at("remove-me")
  await fs.mkdir(path.join(dir, "sub"), { recursive: true })
  await fs.writeFile(path.join(dir, "sub", "file.txt"), "x")

  assert.strictEqual(await removeTree(dir), true)
  assert.strictEqual(await exists(dir), false)
  assert.strictEqual(await removeTree(dir), true)

  await assert.rejects(removeTree(path.parse(sandbox).root), /filesystem root/)
})

test("relative paths are rejected, not resolved against the cwd", async () => {
  await assert.rejects(exists("relative\\path"), TypeError)
  await assert.rejects(mkdirs("relative\\path"), TypeError)
  await assert.rejects(copyTree("relative", at("rel-copy")), TypeError)
  await assert.rejects(removeTree("relative"), TypeError)
  await assert.rejects(gitInit("relative"), TypeError)
})

test("gitInit: creates .git and re-initializes an existing repository", async (t) => {
  if (!gitAvailable()) {
    t.skip("git is not available on this machine")
    return
  }
  assert.deepEqual([...gitArgs()], ["init", "-b", "main"])

  const dir = at("git-repo")
  await mkdirs(dir)
  assert.strictEqual(await gitInit(dir), true)
  assert.strictEqual(await isDirectory(path.join(dir, ".git")), true)
  // The default branch is the contract, not whatever the machine's init.defaultBranch says.
  const branch = spawnSync("git", ["symbolic-ref", "--short", "HEAD"], { cwd: dir, encoding: "utf8" })
  assert.strictEqual(branch.stdout.trim(), "main")
  assert.strictEqual(await gitInit(dir), true)
})
test("removeTreeChecked: deletes only what really lives inside the root", async () => {
  const root = at("guard-root")
  const inside = path.join(root, "sub")
  const outside = at("guard-outside")
  await fs.mkdir(inside, { recursive: true })
  await fs.writeFile(path.join(inside, "file.txt"), "x")
  await fs.mkdir(outside, { recursive: true })
  await fs.writeFile(path.join(outside, "keep.txt"), "keep")

  assert.strictEqual(await removeTreeChecked(inside, root), true)
  assert.strictEqual(await exists(inside), false)
  assert.strictEqual(await exists(root), true)

  assert.strictEqual(await removeTreeChecked(outside, root), false)
  assert.strictEqual(await fs.readFile(path.join(outside, "keep.txt"), "utf8"), "keep")

  assert.strictEqual(await removeTreeChecked(root, root), false)
  assert.strictEqual(await exists(root), true)

  assert.strictEqual(await removeTreeChecked(path.join(root, "missing"), root), true)

  const missingRoot = at("guard-missing-root")
  assert.strictEqual(await removeTreeChecked(path.join(missingRoot, "sub"), missingRoot), false)

  await assert.rejects(removeTreeChecked("relative", root), TypeError)
  await assert.rejects(removeTreeChecked(outside, "relative"), TypeError)
})

test("removeTreeChecked: a junction pointing outside the root is refused", async (t) => {
  if (process.platform !== "win32") {
    t.skip("junctions are a Windows feature")
    return
  }
  const root = at("guard-junction-root")
  const target = at("guard-junction-target")
  const link = path.join(root, "link")
  await fs.mkdir(root, { recursive: true })
  await fs.mkdir(target, { recursive: true })
  await fs.writeFile(path.join(target, "keep.txt"), "keep")

  const made = spawnSync("cmd", ["/c", "mklink", "/J", link, target], { encoding: "utf8" })
  if (made.status !== 0) {
    t.skip("mklink /J failed: " + String(made.stderr || made.stdout || made.error).trim())
    return
  }

  assert.strictEqual(await removeTreeChecked(link, root), false)
  assert.strictEqual(await fs.readFile(path.join(target, "keep.txt"), "utf8"), "keep")
  // Node reports a junction as a symbolic link, never as its target directory.
  assert.strictEqual((await fs.lstat(link)).isSymbolicLink(), true)
})
