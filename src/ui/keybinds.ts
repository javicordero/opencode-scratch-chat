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
 * The default keybinds of the plugin's commands, by the name each `Command` takes its `bind` from.
 * They avoid the host's own defaults: `mod+t`/`mod+shift+t` (tabs), `mod+n` (new session),
 * `mod+comma`/`mod+shift+comma` (settings) and `mod+shift+o`/`mod+shift+s` are taken, and the user
 * can change any of these in Settings > Shortcuts.
 */
export const KEYBINDS = {
  /** Opens a new scratch conversation in its own folder under the scratch root. */
  newChat: "mod+shift+n",
  /** Starts a project folder anywhere and opens a new chat inside it. */
  newProject: "mod+alt+n",
  /** Copies the current scratch chat into a project folder of its own. */
  convert: "mod+shift+c",
  /** Opens the plugin's settings: the root folder, the defaults and the shortcut. */
  settings: "mod+alt+comma",
} as const satisfies Readonly<Record<"newChat" | "newProject" | "convert" | "settings", KeybindString>>
