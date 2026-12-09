// The catalog is pure data, so it is checked without a host: both locales must carry the same
// keys at every level, no message may be empty, placeholders must be whole and identical between
// locales, and every Result code the flows can return must have a message.

import assert from "node:assert/strict"
import { test } from "node:test"
import { en, es, failureMessage, type Translate } from "../src/ui/i18n.ts"

// Every code a Result carries, as the flows, path validation and main-process adapters emit them.
const ERROR_CODES: readonly string[] = [
  "name.empty",
  "name.tooLong",
  "name.illegalChars",
  "name.reservedWord",
  "name.trailingDotSpace",
  "name.exists",
  "target.exists",
  "path.empty",
  "path.notAbsolute",
  "path.missing",
  "path.notDirectory",
  "path.exists",
  "path.notWritable",
  "path.illegal",
  "root.unavailable",
  "git.missing",
  "git.failed",
  "server.unavailable",
  "location.failed",
  "session.notFound",
  "session.failed",
  "session.move.failed",
  "session.busy",
  "session.duplicate",
  "copy.failed",
  "copy.partial",
  "move.failed",
  "move.directoryMissing",
  "delete.locked",
  "delete.failed",
  "adopted.nothing",
  "convert.sameFolder",
  "convert.unavailable",
  "http.error",
  "network.error",
]

type Node = { leaf: boolean; children: Map<string, Node> }

function emptyNode(): Node {
  return { leaf: false, children: new Map() }
}

// Splits dotted keys into a tree of segments, keeping leaf and branch apart so that a key can be
// both ("settings.root" and "settings.root.default" both exist).
function tree(messages: Readonly<Record<string, string>>): Node {
  const root: Node = emptyNode()
  for (const key of Object.keys(messages)) {
    let node: Node = root
    for (const segment of key.split(".")) {
      let child: Node | undefined = node.children.get(segment)
      if (child === undefined) {
        child = emptyNode()
        node.children.set(segment, child)
      }
      node = child
    }
    node.leaf = true
  }
  return root
}

function prefix(path: string, segment: string): string {
  return path === "" ? segment : path + "." + segment
}

type Differences = { onlyEnglish: string[]; onlySpanish: string[]; leafMismatch: string[] }

function compareEnglish(left: Node, right: Node, path: string, into: Differences): void {
  for (const segment of left.children.keys()) {
    const shared: Node | undefined = right.children.get(segment)
    if (shared === undefined) {
      into.onlyEnglish.push(prefix(path, segment))
      continue
    }
    const here: string = prefix(path, segment)
    const child: Node = left.children.get(segment) as Node
    if (child.leaf !== shared.leaf) into.leafMismatch.push(here)
    compareEnglish(child, shared, here, into)
  }
  for (const segment of right.children.keys()) {
    if (!left.children.has(segment)) into.onlySpanish.push(prefix(path, segment))
  }
}

const PLACEHOLDER: RegExp = /\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g

function placeholders(template: string): readonly string[] {
  return Array.from(template.matchAll(PLACEHOLDER), (match: RegExpMatchArray): string => String(match[1]))
}

function balanceProblem(template: string): string | null {
  const opens: number = template.split("{{").length - 1
  const closes: number = template.split("}}").length - 1
  if (opens !== closes) return opens + " opening vs " + closes + " closing"
  const rest: string = template.replace(PLACEHOLDER, "")
  if (rest.includes("{") || rest.includes("}")) return "stray brace: " + rest
  return null
}

const english: Readonly<Record<string, string>> = en
const spanish: Readonly<Record<string, string>> = es
const catalogues = [
  { locale: "en", messages: english },
  { locale: "es", messages: spanish },
]

test("en and es carry the same keys at every level", () => {
  const found: Differences = { onlyEnglish: [], onlySpanish: [], leafMismatch: [] }
  compareEnglish(tree(en), tree(es), "", found)
  assert.deepEqual(found.onlyEnglish, [], "keys only in en")
  assert.deepEqual(found.onlySpanish, [], "keys only in es")
  assert.deepEqual(found.leafMismatch, [], "keys that are a message in one locale and a group in the other")
  assert.strictEqual(Object.keys(es).length, Object.keys(en).length, "locale key counts differ")
  assert.ok(Object.keys(en).length > 0, "the catalog is empty")
})

test("every message has text", () => {
  for (const { locale, messages } of catalogues) {
    for (const [key, value] of Object.entries(messages)) {
      assert.strictEqual(typeof value, "string", locale + " " + key + " is not a string")
      assert.notStrictEqual(value.trim(), "", locale + " " + key + " is empty")
      assert.strictEqual(value, value.trim(), locale + " " + key + " has surrounding whitespace")
    }
  }
})

test("placeholders are balanced and identical across locales", () => {
  for (const [key, englishMessage] of Object.entries(english)) {
    const spanishMessage: string = spanish[key] as string
    const expected: readonly string[] = placeholders(englishMessage)
    const found: readonly string[] = placeholders(spanishMessage)
    const problem: string | null = balanceProblem(englishMessage)
    assert.strictEqual(problem, null, "en " + key + ": " + String(problem))
    const spanishProblem: string | null = balanceProblem(spanishMessage)
    assert.strictEqual(spanishProblem, null, "es " + key + ": " + String(spanishProblem))
    assert.deepEqual([...new Set(found)].sort(), [...new Set(expected)].sort(), "es " + key + " placeholders")
  }
})

test("every Result code has an error message in both locales", () => {
  for (const code of ERROR_CODES) {
    assert.ok("error." + code in en, "missing en error." + code)
    assert.ok("error." + code in es, "missing es error." + code)
  }
})

// A minimal catalog reader: the key's template with its placeholders filled, as the host does.
function translate(messages: Readonly<Record<string, string>>): Translate {
  return (key: string, params?: Record<string, string | number | boolean>): string => {
    const template: string | undefined = messages[key]
    if (template === undefined) return key
    if (!params) return template
    return template.replace(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g, (whole: string, name: string): string =>
      Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : whole,
    )
  }
}

test("failureMessage names the path and Settings for an unwritable root", () => {
  const path = "C:\\Users\\someone\\Downloads"
  const englishMessage = failureMessage(translate(english), "path.notWritable", path)
  assert.strictEqual(
    englishMessage,
    "Cannot write to " + path + ": check permissions or change the root folder in Settings.",
  )
  const spanishMessage = failureMessage(translate(spanish), "path.notWritable", path)
  assert.ok(spanishMessage.includes(path), spanishMessage)
  assert.ok(spanishMessage.includes("Ajustes"), spanishMessage)
})

test("failureMessage keeps the detail of other codes in parentheses", () => {
  const t = translate(english)
  assert.strictEqual(failureMessage(t, "git.failed", "C:\\root"), "Git could not start a repository. (C:\\root)")
  assert.strictEqual(failureMessage(t, "root.unavailable"), "The root folder is unavailable.")
  assert.strictEqual(failureMessage(t, "unknown"), "Something went wrong. Try again.")
})

test("plural keys come in one and other", () => {
  const bases: Set<string> = new Set()
  for (const key of Object.keys(en)) {
    const match: RegExpMatchArray | null = key.match(/^(.*)\.(one|other)$/)
    if (match === null) continue
    const base: string = String(match[1])
    bases.add(base)
    assert.ok(base + ".one" in en && base + ".other" in en, "incomplete plural: " + base)
    assert.ok(base + ".one" in es && base + ".other" in es, "incomplete es plural: " + base)
  }
  assert.ok(bases.size > 0, "no plural keys to check")
})
