// The plugin's default keybinds, one chord per command, as the host reads `Command.bind`.
//
// There is no `Keybind` type in the SDK: `Command.bind` is a plain `string`
// (`@opencode/plugin/dist/gui/registries.d.ts:48`, "The default keybind, e.g. `mod+shift+t`"), and
// no keybind module exists in `packages/schema/src`. The grammar below is the one the app parses
// binds with, `parseStroke` in `packages/app/src/shell/commands/command.tsx:181`: a comma-separated
// list of chords, each chord a `+`-joined list of modifiers and one key, lowercased. Modifiers are
// `ctrl`/`control`, `meta`/`cmd`/`command`, `mod` (Cmd on macOS, Ctrl elsewhere), `alt`/`option` and
// `shift`; a key is a lowercase letter, a digit, or one of the names `displayKeybindParts` maps
// (space, tab, enter/return, escape/esc, backspace, delete, insert, home, end, pageup, pagedown,
// up/down/left/right, comma, plus). A value of `"none"` unbinds.

type Modifier = "ctrl" | "control" | "meta" | "cmd" | "command" | "mod" | "alt" | "option" | "shift"

type Letter =
  | "a" | "b" | "c" | "d" | "e" | "f" | "g" | "h" | "i" | "j" | "k" | "l" | "m"
  | "n" | "o" | "p" | "q" | "r" | "s" | "t" | "u" | "v" | "w" | "x" | "y" | "z"

type Digit = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9"

type NamedKey =
  | "space" | "tab" | "enter" | "return" | "escape" | "esc" | "backspace" | "delete" | "insert"
  | "home" | "end" | "pageup" | "pagedown" | "up" | "down" | "left" | "right" | "comma" | "plus"

/** One key of a chord: a lowercase letter, a digit, or a named key. */
type Key = Letter | Digit | NamedKey

/**
 * One chord of a keybind in the host's syntax, as `parseStroke` reads it: a key alone, or a key
 * behind one to three `+`-joined modifiers, e.g. `mod+shift+n`. Comma-separated chords (alternates
 * or a key sequence) are not covered; none of this plugin's defaults use them.
 */
export type KeybindString = Key | `${Modifier}+${Key}` | `${Modifier}+${Modifier}+${Key}` | `${Modifier}+${Modifier}+${Modifier}+${Key}`

/**
 * The default keybinds of the plugin's commands, by the name each `Command` takes its `bind` from,
 * at Rune's parity.
 *
 * Why `mod+shift` and never `alt`: `mod` is Cmd on macOS and Ctrl elsewhere, so the same chord
 * stays reachable on every OS. On Windows and Linux `ctrl+alt` is AltGr on European layouts: the
 * compositor swallows it before the letter arrives, so AltGr+letter types a character instead of
 * firing the bind. On macOS `option+shift+letter` can produce a dead key for the same reason.
 * `shift` keeps each chord out of the plain `mod+letter` space.
 *
 * `c`, `i`, `j` and `u` are avoided as final keys: `mod+shift+c` copies in terminals and is
 * "Inspect element" in DevTools, `mod+shift+i` and `mod+shift+j` open DevTools, and
 * `mod+shift+u` is IBus on Linux.
 *
 * None of them collides with the host: `packages/app/src` binds no chord with these modifier sets
 * for n, m or e. It takes `mod+alt` for b, l, o, g, `[`, `]`, `.` and w
 * (`new-session/workspace/selector.tsx:89`, `new-session/commands.tsx:46`,
 * `new-session/view.tsx:214`, `session/commands/use-session-commands.tsx:756`, `:764`, `:772`,
 * `shell/commands/command.test.ts:95`, `shell/titlebar/titlebar.tsx:593`), and `mod+shift` for a,
 * b, d, f, k, l, o, p, r, s, t, w, x, comma, `[` and `]`. Every value here is redefinable: the user
 * changes or clears any of them in Settings > Shortcuts, and `ctx.keybinds.keybind` shows the result.
 */
export const KEYBINDS = {
  /** Opens a new scratch conversation in its own folder under the scratch root. */
  newChat: "mod+shift+n",
  /** Starts a project folder anywhere and opens a new chat inside it. */
  newProject: "mod+shift+m",
  /** Converts the current conversation into a project folder of its own. */
  convert: "mod+shift+e",
} as const satisfies Readonly<
  Record<"newChat" | "newProject" | "convert", KeybindString>
>
