# Port notes: what came from Rune and what was rewritten

Rune (`scratch-chat`, contract 1.15) is the origin. This port keeps its rules and loses its host
integration, because V2 offers another one. Percentages and LOC come from the port plan,
`opencode-rune-plugins/PORT-V2.md` §8; the status column is this repository.

## Reused, copied and adapted

| Rune module | LOC | Destination here | What changed | Status |
| --- | ---: | --- | --- | --- |
| `src/paths.js` | 199 | `src/shared/paths.ts` | TypeScript, `Result` type imports, same functions (`slugify`, `workspaceName`, `isInsideRoot`, `samePath`, `joinPath`, `validateName`, `validateDirectory`, `RESERVED_WORDS`). Same rules, including `%` as an illegal name character and Windows reserved devices. | In repo; 44 tests ported to `test/paths.test.ts` with `node:test` |
| `test/paths.test.js` | — | `test/paths.test.ts` | Same cases plus UNC and drive-escape ones, on `node --test` instead of the Rune harness. | In repo, passing |
| `src/actions.js` | 55 | `src/shared/actions.ts` | Pure predicates over `{ session, root, showActions }` (Adopt, Convert, Delete), unchanged in meaning; tested in `test/actions.test.ts`. | In repo |
| `src/state.js` | 208 | `host/state.ts` + `settings` store | Normalisation survives; the `Store.Value` + `Changed` edge becomes a `Store.global`-style store declared with an Effect `Schema` (`root`, `showActions`, `location`), and reactivity comes from the store instead of a manual signal. Rune's `bookkeeping` (renamed projects, pending deletes) is not ported. | In repo; tested in `test/state.test.ts` |
| `src/projects.js` | 94 | `src/flows/projects.ts` | `checkTarget` stays pure; `create` swaps `Process.RunAsync` and `Server.RequestAsync` for `ScratchFs.mkdirs`/`gitInit` and the typed client (`vcs.init`, `location.get`). The "an init failure does not roll back the folder" rule is kept; the default parent stays `Scratch-Chat-Projects`. | In repo; tested |
| `src/convert.js` | 94 | `src/flows/convert.ts` | `plan()` stays almost pure (`isInsideRoot`, destination free, not busy); `run()` swaps `fs.copyTree` for the Ipc one, `moveSession` for `client.session.move({ sessionID, directory })`, and keeps "verify after the move, never delete after a 204". | In repo; tested |
| `src/workspaces.js` | 350 | `src/flows/workspaces.ts` | Root rules, naming and the free-name loop survive; the host edge becomes `ScratchFs` + `ctx.sessions` + `ctx.layout.draft`. `adopt`, `remove` and the pending-delete bookkeeping are outside the port's phases. | In repo; tested |
| `src/sdk.js` | 300 | — | URLs, URI encoding, auth and response parsing die: the window's `ctx.client` / `ServerRef.client` generate all of it. Only the `Result` shape and the error-code mapping survive. | Replaced |
| `locales/en.json`, `locales/es.json` | — | `src/ui/i18n.ts` | Catalogs go inline as objects, because the SDK has no locale files. The keys and the English copy are reused almost verbatim; `errors.<code>` became `error.<code>` and plural keys follow the SDK's `<base>.one`/`<base>.other`. Missing keys fall back to English, then to the key itself. | In repo; tested |
| Error codes (`name.*`, `path.*`, `git.*`, `session.*`, `copy.*`, `move.*`) | — | `src/shared/result.ts` and the flows | Unchanged vocabulary, so the catalogs and their tests carry over. `delete.locked` stays unused until Delete is ported. | In repo |

## Rewritten, and why

| Rune module | LOC | Rewritten as | Why |
| --- | ---: | --- | --- |
| `src/fs.js` | 296 | `src/main/fs.ts`, `src/main/git.ts`, `src/shared/ipc.ts`, `src/main/main.ts` | The window has no `child_process`, and `cmd.exe`/`robocopy` exist only to work around that. In `main`, `fs.mkdir`, `fs.cp`, `fs.rm` and `spawn("git", ["init"])` are direct and testable; the window calls them over Ipc. No shell quoting, no exit-code translation from robocopy. | In repo; tested in `test/main-fs.test.ts` |
| `init.js` | 51 | `src/gui.tsx` (`Plugin.define`) | `plugin.defineWindow` + `GetService` do not exist; `Plugin.define({ setup, main, stores, i18n })` is the whole manifest and the ids are the host's. | Planned |
| `src/commands.js` | 113 | `src/ui/commands.ts` | `AddCommand`/`OpenSettings`/toasts become `ctx.add(Command, …)`, `ctx.layout.settings(id)` and `ctx.toast`; no `order` field, ids prefixed by the plugin. | Planned |
| `src/ui.js` | 1045 | `src/ui/*.tsx`, `src/ui/styles.ts` | `ui.row/col/text/field/button` and `view.Memo`/`CreateEditor` do not exist. Solid JSX, `ctx.ui` (`Dialog`, `TextInput`, `Button`, `SettingsRow`, `Switch`, `Icon`), `ctx.add(Style, css)` for layout and `ctx.dialogs.open` for the two dialogs. `ui.TextInput` is controlled, so the editors hold signals. The stylesheet is one string with `sc-` classes and no bare-element or host selectors. | Stylesheet in repo; components planned |
| `src/section.js` | 19 | — | Its only job was to place the two `sidebar.section` rows. V2 has no sidebar slot, so there is nothing to place. | Dropped |

## What did not survive the move

- **The sidebar rows.** Rune's main entry point was two native-looking rows under the host's actions.
  There is no equivalent slot; the port substitutes commands, a header action and, optionally, a
  panel. This is the port's largest visible loss (see [LIMITATIONS.md](LIMITATIONS.md) §2).
- **The conversation row menu and the header "...".** V2 exposes `session.header` and the panel's
  "+" menu, not the built-in session menu.
- **Native-looking row styling.** The row metrics, hover inks and the 3pt seam belonged to the
  host's sidebar; nothing in V2 lets a plugin copy them.
- **`contract.test.js` and `section.test.js`.** Both assert Rune's manifest and its slot placement,
  so they die with them. The rest of the suite was written against injected services and survives
  the adaptation.
- **The settings-page "Show"/"Reveal" behaviour.** Rune shelled out to Explorer; the port needs a
  main-process call (or `shell.openPath`, which is Electron in `main`) before it can promise it.
  Pending.

## What the port adds

- An Ipc contract (`ScratchFs`) that did not exist, with absolute-path-only inputs and explicit
  failure by throwing.
- `git init` in the main process for the root, because `vcs.init` cannot distinguish "already a
  repository" from "inside another repository".
- A no-overwrite copy (`force: false, errorOnExist: true`) and a `removeTree` that refuses a
  filesystem root.
- A typed layering (`shared` / `main` / `host` / `flows` / `ui`) so the pure rules stay under
  `node --test` without a window.

## Not yet decided

- Whether the root project is still renamed to "Scratch Chats" (`src/group.js` in Rune). The
  endpoint exists (`project.update`), but the port's phases do not schedule it.
- Whether Adopt and Delete come back.
- Whether the settings from a Rune install are migrated. Today they are not read.