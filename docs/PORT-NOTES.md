# Port notes: what came from Rune and what was rewritten

Rune (`scratch-chat`, contract 1.15) is the origin. This port keeps its rules and loses its host
integration, because V2 offers another one. Percentages and LOC come from the port plan,
`opencode-rune-plugins/PORT-V2.md` §8; the status column is this repository.

## Reused, copied and adapted

| Rune module | LOC | Destination here | What changed | Status |
| --- | ---: | --- | --- | --- |
| `src/paths.js` | 199 | `src/shared/paths.ts` | TypeScript, `Result` imports, same functions (`slugify`, `workspaceName`, `isInsideRoot`, `samePath`, `joinPath`, `validateName`, `validateDirectory`, `RESERVED_WORDS`) and same rules, including `%` as an illegal name character and Windows reserved devices. | In repo; tests in `test/paths.test.ts` and `test/paths.edge.test.ts` |
| `test/paths.test.js` | — | `test/paths.test.ts` | Same cases, on `node --test` instead of the Rune harness; `paths.edge.test.ts` adds UNC and drive-escape cases. | In repo |
| `src/actions.js` | 55 | `src/shared/actions.ts` | Pure predicates over `{ session, root, showActions }`; `canConvert` now covers both origins (the root conversation and a chat folder), and the separate `canAdopt` is gone. | In repo; tested |
| `src/state.js` | 208 | `src/host/state.ts` | Normalisation survives (`normalizeSettings`, `applySettingsPatch`); the `Store.Value` + `Changed` edge becomes `Store.global(Schema, initial)` with `prefs.value`/`.set`, so reactivity comes from the store. From Rune's `bookkeeping` only the renamed-project record survives (the pending-delete list is not part of the port). | In repo; tested |
| `src/projects.js` | 94 | `src/flows/projects.ts` | `checkTarget` stays pure; `create` swaps `Process.RunAsync` and `Server.RequestAsync` for `ScratchFs.mkdirs`/`gitInit` and the typed client (`vcs.init`, `location.get`). The "an init failure does not roll back the folder" rule is kept; the default parent stays `Scratch-Chat-Projects`. | In repo; tested |
| `src/convert.js` | 94 | `src/flows/convert.ts` | `plan()` stays almost pure (`isInsideRoot`, destination free, not busy); `run()` swaps `fs.copyTree` for the Ipc one, `moveSession` for `client.session.move({ sessionID, directory })`, and keeps "verify after the move, never delete after a 204". | In repo; tested |
| `src/workspaces.js` | 350 | `src/flows/workspaces.ts` | Root rules, naming and the free-name loop survive (50 probes, then `name.exists`); the host edge becomes `ScratchFs` + `ctx.sessions` + `ctx.layout.draft`. `adopt` is ported; `remove` and the pending-delete bookkeeping are not (see [LIMITATIONS.md](LIMITATIONS.md) §12). | In repo; tested |
| `src/sdk.js` | 300 | — | URLs, URI encoding, auth and response parsing die: the window's `ctx.client` / `ServerRef.client` generate all of it. The `Result` shape and the error-code mapping survive, and the bridge turns a `ConflictError` into "already has Git". | Replaced |
| `locales/en.json`, `locales/es.json` | — | `src/ui/i18n.ts` | Catalogs inline, because the SDK has no locale files. The keys and the English copy are reused almost verbatim; `errors.<code>` became `error.<code>` and plurals follow the SDK's `<base>.one`/`<base>.other`. | In repo; tested |
| Error codes (`name.*`, `path.*`, `git.*`, `session.*`, `copy.*`, `move.*`) | — | `src/shared/result.ts`, the flows and the catalogs | Unchanged vocabulary; the bridge adds the transport-level ones (`location.failed`, `session.failed`, `session.move.failed`). The `delete.*` codes are not part of the port. | In repo; tested |

## Rewritten, and why

| Rune module | LOC | Rewritten as | Why |
| --- | ---: | --- | --- |
| `src/fs.js` | 296 | `src/main/fs.ts`, `src/main/git.ts`, `src/shared/ipc.ts`, `src/main/main.ts` | The window has no `child_process`, and `cmd.exe`/`robocopy` exist only to work around that. In `main`, `fs.mkdir`, `fs.cp`, `fs.rm` and `spawn("git", ["init"])` are direct and testable; the window calls them over Ipc. No shell quoting, no robocopy exit codes. | In repo; tested |
| `init.js` | 51 | `src/gui.tsx` | `plugin.defineWindow` + `GetService` do not exist; `Plugin.define({ stores, i18n, icons, os, setup, main })` is the whole manifest and the ids are the host's. | In repo |
| `src/commands.js` | 113 | `src/ui/{commands,keybinds}.ts` | `AddCommand`/`OpenSettings`/toasts become `ctx.add(Command, …)`, `ctx.layout.settings(id)` and `ctx.toast`; no `order` field, ids prefixed by the plugin. Three bound commands (new, project, convert) with Rune's default chords restored, plus settings with no bind. | In repo |
| `src/ui.js` | 1045 | `src/ui/*.tsx`, `src/ui/{dialog-model,format,icons,styles,window-bottom}.{ts,tsx}` | `ui.row/col/text/field/button` and `view.Memo`/`CreateEditor` do not exist. Solid JSX, `ctx.ui` (`Dialog`, `TextInput`, `Button`, `SettingsRow`, `Switch`, `IconButton`, `Tooltip`, `MenuItem`), `ctx.add(Style, css)` and `ctx.dialogs.open`. `ui.TextInput` is controlled, so the dialogs keep a form model. | In repo; dialog model and format tested |
| `src/section.js` | 19 | — | Its only job was to place the two `sidebar.section` rows. V2 has no sidebar slot, so there is nothing to place. | Dropped |

## What did not survive the move

- **The sidebar rows.** Rune's main entry point was two native-looking rows under the host's actions.
  There is no equivalent slot; the port substitutes four commands, a header button, two location-menu
  rows and a strip under the window. This is the largest visible loss (see
  [LIMITATIONS.md](LIMITATIONS.md) §2).
- **The conversation row menu and the header "...".** V2 exposes `session.header` and the location
  menu, not the built-in session menu.
- **Native-looking row styling.** The row metrics, hover inks and the 3pt seam belonged to the host's
  sidebar; nothing in V2 lets a plugin copy them.
- **The settings page's "Show" (open the folder in Explorer).** Rune shelled out; the port has no
  equivalent in a window (Electron's `shell` lives only in `main`), and no Ipc method opens a folder
  yet. The page keeps the root field, the switch, the default project folder and the shortcuts.
- **`contract.test.js` and `section.test.js`.** Both assert Rune's manifest and its slot placement, so
  they die with them. The rest of the suite was written against injected services and survives.

## What the port adds

- An Ipc contract (`ScratchFs`, id `<ctx.id>.fs`) that did not exist, with
  absolute-path-only inputs and explicit failure by throwing. The id follows the host's rule for the
  runtime plugin id; see [LIMITATIONS.md](LIMITATIONS.md) §21.
- `git init` in the main process for the root, because `vcs.init` cannot distinguish "already a
  repository" from "inside another repository".
- A no-overwrite copy (`force: false, errorOnExist: true`) and a `removeTree` that refuses a
  filesystem root.
- A typed layering (`shared` / `main` / `host` / `flows` / `ui`) so the pure rules and formatting stay
  under `node --test` without a window.
- `os: ["windows", "macos", "linux"]` (the SDK's spelling: "macos", not "darwin"), so the
  host loads the plugin on every desktop OS; the Windows path checks remain and POSIX absolute
  paths are accepted elsewhere.

## Not decided

- Whether the root project is still renamed to "Scratch Chats" (Rune's `src/group.js`). The endpoint
  exists (`project.update`), but the port does not call it.
- Whether Delete ever comes back: not planned today (dropped by decision; see
  [LIMITATIONS.md](LIMITATIONS.md) §12).
- Whether Rune settings are ever migrated; today they are not read.