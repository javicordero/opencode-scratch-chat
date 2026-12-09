// The plugin's own artwork, inline as SVG documents for `Plugin.define({ icons })`: the GUI SDK
// takes each icon as an SVG document in text, and the host registers it before any setup runs, so
// this file imports nothing (no `?raw` imports, no Vite-only module types).
//
// Drawing rules from the SDK's `Declarations.icons`: the document's `viewBox` frames the drawing and
// the host scales it to the place that shows it, so every shape sits on the app's 16px grid; the
// drawing paints with `currentColor` so it takes the color of that place (a pill's `tone`, a menu
// row's ink); and an `id` would be shared by the whole window, so these documents declare none.

/**
 * The scratch chat's mark: a chat bubble whose top-right corner is cut back like a torn-off note,
 * with its tail at the bottom left. A 16x16 drawing in `currentColor`, so it follows the ink of
 * the palette row, tab strip or titlebar that shows it.
 */
export const SCRATCH_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round">
  <path d="M10.25 2.5H4.5A2.5 2.5 0 0 0 2 5v5A2.5 2.5 0 0 0 4.5 12.5h1.25v2.75L9.5 12.5h2A2.5 2.5 0 0 0 14 10V5.75Z" />
</svg>`

/**
 * The icons this plugin declares, by the name it reads them back with: `icons.scratch` is the value
 * `ctx.icons.scratch` holds once the host registers it, ready for every SDK field that takes an
 * `IconName`.
 */
export const icons = { scratch: SCRATCH_SVG } as const
