// Tests for the stylesheet in `src/ui/styles.ts`. The sheet is a plain string contributed to the
// host with `ctx.add(Style, styles)`, so nothing below can use a browser: these tests read the text
// and assert the shape it must keep (the enter animation, reduced motion, and no host leakage).
//
// The parser is deliberately small, and every step is documented here:
//   1. `stripComments` removes comment blocks, so commented-out CSS can neither satisfy a test nor
//      break a selector check.
//   2. `parseNodes` walks the sheet once. Text up to the next block opener is the prelude of a
//      block; an `@...` prelude becomes an at-rule (`@media`, `@keyframes`) whose body is parsed
//      recursively, and any other prelude becomes a rule whose body is split into
//      `property: value` declarations. A `;` at the top level before any block opener is a
//      blockless at-statement and is skipped.
//   3. `styleRules` flattens the tree, skipping the `from`/`to`/`n%` frame selectors inside
//      `@keyframes`; style rules inside `@media` are kept, because their selectors are real.
//   4. `splitTopLevel`/`splitSelector` only split on commas, combinators and whitespace that sit
//      outside `(...)`, `[...]` and quoted strings, so a comma or `+` inside `:not(...)` or an
//      attribute selector cannot fool a check.

import assert from "node:assert/strict"
import { test } from "node:test"
import { CLASSES, styles } from "../src/ui/styles.ts"

interface Declaration {
  property: string
  value: string
}

interface RuleNode {
  kind: "rule"
  selector: string
  declarations: Declaration[]
}

interface AtNode {
  kind: "at"
  name: string
  params: string
  body: Node[]
}

type Node = RuleNode | AtNode

/** Property prefixes that must never be animated or transitioned: they force layout. */
const LAYOUT_PROPERTY = /^(?:width|height|margin|padding|top|left|right|bottom|inset|flex|grid)/

/** A selector part the sheet may use: the plugin's own classes, or the motion root attribute. */
const ALLOWED_SELECTOR_PART =
  /^(?:\.sc-[a-z0-9-]+(?:[:]{1,2}[a-z-]+(?:\([^()]*\))?)?|:root\[\s*data-motion\s*=\s*"[a-z]+"\s*\])$/i

/** Host selectors that would leak outside the plugin if they ever appeared as a selector. */
const FORBIDDEN_IN_SELECTOR = ["body", "html", "[data-tab", "[data-titlebar", ".v2-", "#"]

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "")
}

/** Splits `input` on `isSeparator` characters seen at bracket/paren/quote depth zero. */
function splitTopLevel(input: string, isSeparator: (char: string) => boolean): string[] {
  const parts: string[] = []
  let depth = 0
  let quote: string | null = null
  let start = 0
  for (let i = 0; i < input.length; i++) {
    const char = input[i] as string
    if (quote !== null) {
      if (char === quote) quote = null
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      continue
    }
    if (char === "(" || char === "[") {
      depth++
      continue
    }
    if (char === ")" || char === "]") {
      depth--
      continue
    }
    if (depth === 0 && isSeparator(char)) {
      parts.push(input.slice(start, i))
      start = i + 1
    }
  }
  parts.push(input.slice(start))
  return parts
}

/** The next block opener or top-level `;` at or after `from`. */
function findBoundary(input: string, from: number): { index: number; char: "{" | ";" } | null {
  let depth = 0
  let quote: string | null = null
  for (let i = from; i < input.length; i++) {
    const char = input[i] as string
    if (quote !== null) {
      if (char === quote) quote = null
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      continue
    }
    if (char === "(") depth++
    else if (char === ")") depth--
    else if (depth === 0 && (char === "{" || char === ";")) return { index: i, char }
  }
  return null
}

/** The body of the block that opens at `open`, found by matching braces. */
function sliceBlock(input: string, open: number): { body: string; end: number } {
  let depth = 0
  for (let i = open; i < input.length; i++) {
    const char = input[i] as string
    if (char === "{") depth++
    else if (char === "}") {
      depth--
      if (depth === 0) return { body: input.slice(open + 1, i), end: i + 1 }
    }
  }
  throw new Error("unbalanced CSS: a block is never closed")
}

function parseDeclarations(body: string): Declaration[] {
  const declarations: Declaration[] = []
  for (const chunk of splitTopLevel(body, (char) => char === ";")) {
    const text = chunk.trim()
    if (text === "") continue
    const colon = text.indexOf(":")
    if (colon <= 0) throw new Error(`malformed declaration: ${text}`)
    declarations.push({
      property: text.slice(0, colon).trim(),
      value: text.slice(colon + 1).trim(),
    })
  }
  return declarations
}

function parseNodes(input: string): Node[] {
  const nodes: Node[] = []
  let cursor = 0
  for (;;) {
    while (cursor < input.length && /\s/.test(input[cursor] as string)) cursor++
    if (cursor >= input.length) return nodes
    const boundary = findBoundary(input, cursor)
    if (boundary === null) throw new Error("unbalanced CSS: a prelude has no block")
    if (boundary.char === ";") {
      cursor = boundary.index + 1
      continue
    }
    const prelude = input.slice(cursor, boundary.index).trim()
    const block = sliceBlock(input, boundary.index)
    cursor = block.end
    if (prelude.startsWith("@")) {
      const match = /^@([\w-]+)\s*([\s\S]*)$/.exec(prelude)
      if (match === null) throw new Error(`malformed at-rule: ${prelude}`)
      nodes.push({
        kind: "at",
        name: (match[1] as string).toLowerCase(),
        params: (match[2] as string).trim(),
        body: parseNodes(block.body),
      })
      continue
    }
    if (prelude === "") throw new Error("malformed CSS: a rule has no selector")
    nodes.push({ kind: "rule", selector: prelude, declarations: parseDeclarations(block.body) })
  }
}

/** Style rules of the sheet, i.e. not the frame selectors inside `@keyframes`. */
function styleRules(nodes: Node[], insideKeyframes = false): RuleNode[] {
  const rules: RuleNode[] = []
  for (const node of nodes) {
    if (node.kind === "rule") {
      if (!insideKeyframes) rules.push(node)
      continue
    }
    rules.push(...styleRules(node.body, insideKeyframes || node.name === "keyframes"))
  }
  return rules
}

function atRules(nodes: Node[], name: string): AtNode[] {
  const found: AtNode[] = []
  for (const node of nodes) {
    if (node.kind !== "at") continue
    if (node.name === name) found.push(node)
    found.push(...atRules(node.body, name))
  }
  return found
}

/** Each selector of a comma-separated list, trimmed. */
function splitSelector(selector: string): string[] {
  return splitTopLevel(selector, (char) => char === ",").map((part) => part.trim())
}

/** Each component of one complex selector, split on combinators and whitespace. */
function selectorParts(selector: string): string[] {
  const parts = splitTopLevel(selector, (char) => /\s/.test(char) || char === ">" || char === "+" || char === "~")
  return parts.map((part) => part.trim()).filter((part) => part !== "")
}

/** True for declarations that switch the animation off, without `!important`. */
function disablesAnimation(declarations: Declaration[]): boolean {
  return declarations.some(
    (declaration) =>
      /^animation(?:-|$)/.test(declaration.property) &&
      /(?:^|[\s,])none(?:$|[\s,])|(?:^|[\s,])0m?s(?:$|[\s,])/i.test(declaration.value),
  )
}

const css = stripComments(styles)
const tree = parseNodes(css)
const rules = styleRules(tree)

test("the enter animation is wired to .sc-anim-in with a 150ms ease-out curve", () => {
  assert.ok(styles.includes(".sc-anim-in"), "the sheet declares no .sc-anim-in rule")

  const keyframes = atRules(tree, "keyframes").find((node) => /\bsc-enter\b/.test(node.params))
  assert.ok(keyframes, "the sheet declares no @keyframes sc-enter")

  assert.ok(styles.includes("150ms"), "the sheet never names the 150ms duration")
  assert.match(
    css,
    /cubic-bezier\(\s*0\.2\s*,\s*0\s*,\s*0\s*,\s*1\s*\)/,
    "the sheet never declares the cubic-bezier(0.2, 0, 0, 1) curve",
  )

  const declarations = rules
    .filter((rule) => splitSelector(rule.selector).some((part) => selectorParts(part).includes(".sc-anim-in")))
    .flatMap((rule) => rule.declarations)
    .filter((declaration) => /^animation(?:-|$)/.test(declaration.property))
  assert.ok(declarations.length > 0, ".sc-anim-in declares no animation")

  const animation = declarations.map((declaration) => declaration.value).join(" ")
  assert.match(animation, /\bsc-enter\b/, ".sc-anim-in does not use the sc-enter keyframes")
  assert.match(animation, /\b150ms\b/, ".sc-anim-in does not run for 150ms")
  assert.match(
    animation,
    /cubic-bezier\(\s*0\.2\s*,\s*0\s*,\s*0\s*,\s*1\s*\)/,
    ".sc-anim-in does not use the cubic-bezier(0.2, 0, 0, 1) curve",
  )
})

test("reduced motion is honoured by the media query and by the data-motion attribute", () => {
  const media = atRules(tree, "media").find((node) => /prefers-reduced-motion\s*:\s*reduce/.test(node.params))
  assert.ok(media, "the sheet has no @media (prefers-reduced-motion: reduce)")

  const mediaTarget = styleRules(media.body).find(
    (rule) => rule.selector.includes(".sc-anim-in") && disablesAnimation(rule.declarations),
  )
  assert.ok(mediaTarget, "the reduced-motion media query does not switch .sc-anim-in off")

  assert.match(
    css,
    /:root\[\s*data-motion\s*=\s*"reduce"\s*\]/,
    'the sheet never targets :root[data-motion="reduce"]',
  )
  const attributeTarget = rules.find(
    (rule) =>
      /data-motion\s*=\s*"reduce"/.test(rule.selector) &&
      rule.selector.includes(".sc-anim-in") &&
      disablesAnimation(rule.declarations),
  )
  assert.ok(attributeTarget, ':root[data-motion="reduce"] does not switch .sc-anim-in off')
})

test("every selector stays scoped to .sc- classes or the motion root attribute", () => {
  assert.ok(rules.length >= 10, "the parser found almost no rules, so the sheet or the parser regressed")
  assert.ok(
    rules.some((rule) => splitSelector(rule.selector).includes(".sc-root")),
    "the sheet no longer styles .sc-root, so the parser is probably reading the wrong text",
  )

  for (const rule of rules) {
    for (const selector of splitSelector(rule.selector)) {
      for (const forbidden of FORBIDDEN_IN_SELECTOR) {
        assert.ok(
          !selector.includes(forbidden),
          `selector "${selector}" reaches the host with "${forbidden}"`,
        )
      }
      for (const part of selectorParts(selector)) {
        assert.match(
          part,
          ALLOWED_SELECTOR_PART,
          `selector "${selector}" uses "${part}", which is neither a .sc- class nor :root[data-motion=...]`,
        )
      }
    }
  }
})

test("the sheet keeps no !important, no will-change and animates no layout property", () => {
  assert.ok(!css.includes("!important"), "the sheet uses !important, which the host cannot override")
  assert.ok(!/\bwill-change\b/.test(css), "the sheet asks the compositor to keep layers alive")

  for (const rule of rules) {
    for (const declaration of rule.declarations) {
      if (!/^(?:transition|animation)(?:-|$)/.test(declaration.property)) continue
      const animated = splitTopLevel(declaration.value, (char) => /\s/.test(char) || char === ",")
      for (const part of animated) {
        const property = part.trim()
        assert.ok(
          !LAYOUT_PROPERTY.test(property),
          `${rule.selector} animates or transitions the layout property "${property}"`,
        )
      }
    }
  }
})

test("@keyframes sc-enter only animates opacity and transform", () => {
  const keyframes = atRules(tree, "keyframes").find((node) => /\bsc-enter\b/.test(node.params))
  assert.ok(keyframes, "the sheet declares no @keyframes sc-enter")
  const frames = keyframes.body
  assert.ok(frames.length > 0, "@keyframes sc-enter has no frames")

  const animated = new Set<string>()
  for (const frame of frames) {
    assert.equal(frame.kind, "rule", "@keyframes sc-enter contains something other than frames")
    if (frame.kind !== "rule") continue
    assert.match(frame.selector, /^(?:from|to|\d+(?:\.\d+)?%)$/, `unexpected frame selector "${frame.selector}"`)
    for (const declaration of frame.declarations) animated.add(declaration.property)
  }

  for (const property of animated) {
    assert.ok(
      property === "opacity" || property === "transform",
      `@keyframes sc-enter animates "${property}", which is not opacity or transform`,
    )
  }
  assert.ok(animated.has("opacity"), "@keyframes sc-enter never animates opacity")
})

/** Declarations of every rule whose selector targets `className`. */
function declarationsOf(className: string): Declaration[] {
  return rules
    .filter((rule) => splitSelector(rule.selector).some((part) => selectorParts(part).includes(className)))
    .flatMap((rule) => rule.declarations)
}

test("the root-path row keeps the input shrinkable and the buttons inside it", () => {
  const input = declarationsOf(".sc-input")
  const flex = input.find((declaration) => declaration.property === "flex")
  assert.ok(flex, ".sc-input declares no flex sizing")
  assert.match(flex.value, /^1\s+1\s+\d+px$/, ".sc-input does not grow and shrink from a base width")
  assert.ok(
    input.some((declaration) => declaration.property === "min-width" && declaration.value === "0"),
    ".sc-input cannot shrink below its content width",
  )
  assert.ok(
    input.some((declaration) => declaration.property === "text-overflow" && declaration.value === "ellipsis"),
    ".sc-input does not hint that long text is truncated",
  )

  for (const className of [".sc-row-wrap", ".sc-actions-wrap"]) {
    assert.ok(
      declarationsOf(className).some(
        (declaration) => declaration.property === "flex-wrap" && declaration.value === "wrap",
      ),
      `${className} does not wrap`,
    )
  }
  assert.ok(
    declarationsOf(".sc-actions-wrap").some(
      (declaration) => declaration.property === "min-width" && declaration.value === "0",
    ),
    ".sc-actions-wrap cannot shrink inside the row",
  )
})

test("CLASSES names each class the sheet scopes to", () => {
  for (const [key, className] of Object.entries(CLASSES)) {
    assert.match(className, /^sc-[a-z0-9-]+$/, `CLASSES.${key} is not an sc- class`)
    assert.ok(css.includes(`.${className}`), `CLASSES.${key} (${className}) has no rule in the sheet`)
  }
})