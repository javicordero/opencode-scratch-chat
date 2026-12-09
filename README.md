# Scratch Chat

Scratch Chat is a GUI plugin for OpenCode Desktop V2 (the `@opencode/plugin/gui` API) that turns
"start a scratch conversation" into one click. Every scratch chat gets a folder of its own under a
single workspace root that holds one `.git`, so the app shows one project ("Scratch Chats") while
each conversation works in its own directory. A second flow promotes a conversation into a real
project folder, and a third starts a real project anywhere.

> **Status: implemented, not published, not yet run in the app.** The entry, the three flows, the
> host adapters and the UI are in the tree and the build and the unit suite are green. What is and is
> not verified — and the numbers — is in [`STATUS.md`](STATUS.md), with the run record in
> [docs/ROADMAP.md §Verification](docs/ROADMAP.md#verification) and the manual script in
> [docs/VALIDATION.md](docs/VALIDATION.md).

## What it does

- **New scratch session.** Creates `<root>\<YYYY-MM-DD>-<slug>` (a folder name from the date and the
  first prompt), makes sure the root and its single `.git` exist, registers the folder as a project
  and opens a new chat there. No dialog.
- **New project.** A dialog with a name and a location: one folder under an existing parent, a
  `git init` in it, the project registered and a new empty chat opened inside.
- **Convert to Project.** Copies the open scratch chat into a folder of its own, initialises a
  repository there and moves the session into it. The session id and history stay; the source folder
  is never deleted.
- **Adopt into workspace.** Moves a conversation that was started at the root itself into a folder of
  its own, keeping its id and history.
- English and Spanish catalogs, and a strip under the window while the root is still unset.

## Surfaces

Everything below is registered from the plugin's window setup; ids are prefixed by the host with the
plugin's own id.

| Surface | What it is |
| --- | --- |
| Titlebar item *New scratch session* | Icon `prompt`, tooltip with its shortcut; same action as the `new` command. |
| Titlebar item *New project* | Icon `grid-plus`, tooltip with its shortcut; opens the project dialog, like the `project` command. |
| Composer pill *Convert to Project…* | Above the composer, only for a scratch chat inside the root that is not working. |
| Composer pill *Adopt into workspace…* | Same place, for a routed conversation that sits at the root itself. |
| Palette commands | `new`, `project`, `convert`, `adopt`, `delete` and `settings`, each in the "Scratch Chats" group. |
| Conversation location menu | *Copy path* for the conversation's directory. |
| Settings page | Root folder, show-actions switch, default project folder, and the shortcuts shown for reference. |
| Window strip | Shown only while the root is not configured, with a button to the settings page. |

## Shortcuts

| Action | Default | Windows | Rebindable |
| --- | --- | --- | --- |
| New scratch session | `mod+alt+shift+n` | `Ctrl+Alt+Shift+N` | Yes |
| New project | `mod+alt+shift+m` | `Ctrl+Alt+Shift+M` | Yes |
| Convert to Project | `mod+shift+c` | `Ctrl+Shift+C` | Yes |
| Adopt into workspace | `mod+shift+e` | `Ctrl+Shift+E` | Yes |
| Settings, delete | none | none | Yes |

Change or clear them in **Settings › Shortcuts** of the host. The host persists the chords in its own
`settings.v3`, not in `opencode.json`; the plugin only declares the default `Command.bind` strings
and reads the effective chord back for its tooltips.

`Ctrl+Alt` is **AltGr** on Windows keyboards, and the input composer consumes the letter before the
shortcut sees it, so a `ctrl+alt` chord cannot be relied on there (observed in Rune). Every default
uses `Ctrl+Alt+Shift` or `Ctrl+Shift` for that reason.

## Requirements

- **OpenCode Desktop V2** with the GUI plugin API. Built against the SDK `@opencode/plugin` **2.4.6**
  (from npm); the app used as the target is **2.4.5**, the installed build used for validation. The
  GUI API first appeared in 2.2.0. Pin the app version: there is no `apiVersion` and the contract is
  experimental (below).
- **Windows 10/11.** The plugin declares `os: ["windows"]` and its path rules, its filesystem work
  (in the desktop main process) and its tests are Windows-first; the host does not load it elsewhere.
- **Git** on `PATH`. It initialises the root repository and the target of a conversion.
- **Node.js 20 or newer** to build the bundle (tested with 24.22.3; Vite 7.3.7, Solid 1.9.17,
  TypeScript 7.0.2, Effect 4).

## Install locally

The plugin is not published. Two things are needed: the bundle, and a config the app reads.

```powershell
npm ci
npm run build          # writes dist/gui-experimental.cjs, one CommonJS file
```

The app only reads `opencode.json(c)`, never `cli.json`. For a run that does not touch your real
configuration, `docs/VALIDATION.md` §3 sets `OPENCODE_CONFIG_DIR` to a throwaway config root —
confirmed with `opencode debug paths config` (`packages/util/src/global.ts:79`) — and copies the
bundle into `$cfg\plugins\local` as `gui-experimental.cjs`.

To use the real global config instead, at `%USERPROFILE%\.config\opencode\opencode.json`:

```json
{
  "plugins": ["./plugins/local"]
}
```

A local plugin directory is resolved like this: with a `package.json` that has a `name` and an
`exports` map, the host resolves `./gui-experimental` through them; without one, it loads
`gui-experimental.cjs` (or `.js`) **at the directory root**. This package declares
`"./gui-experimental": "./dist/gui-experimental.cjs"`, so a directory holding this `package.json`
resolves the bundle directly, while a directory holding only the file needs its name at the root.

Restart the app after changing the list (a window cannot supply main-process code). Afterwards every
rebuild reloads the plugin's GUI in every window and in the main process; the server entry does not
restart. **Settings > Extensions > Plugins** lists the plugin and whether it loaded — a `setup` that
throws only shows up there.

## Experimental API, no contract

The GUI plugin API is experimental: the export is named `gui-experimental` for that reason. There is
no `apiVersion` field, no signature, no sandbox and no permission model; the bundle is evaluated in
every window and once in the desktop main process with full Node and Electron access. The API has
already broken between minors (2.4.0 removed two icon names and restricted `System.open`). Treat an
app update as a possible breaking change, pin the version, and re-check the plugin list after
updating. The full list is in [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

## How it lays out your files

```text
%LOCALAPPDATA%\Scratch Chat\     <- the workspace root (changeable in the settings page)
  .git\                          <- created once, no commits, no remote
  2026-12-08-my-chat\            <- one conversation
  2026-12-08-chat-2\
```

- The folder name is `<YYYY-MM-DD>-<slug>`: the local date and a slug of the first prompt, with
  `-2`, `-3`… when the name is taken.
- The plugin writes **only** `.git` and conversation folders at the root: no `AGENTS.md`, no
  `.gitignore`, no marker file. Nothing outside the root is created by the scratch flow.
- **This is an organizational separation, not a security sandbox.** One root means one git
  worktree: file tools and the shell can reach every folder underneath it, and an `AGENTS.md` at the
  root applies to every chat. See [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

## Repository structure

```text
src/
  gui.tsx            entry: Plugin.define({ stores, i18n, icons, os, setup, main })
  shared/            pure types, Result, paths, action predicates, Ipc contract
  main/              main-process code behind Ipc: node:fs and git (no SDK UI imports)
  host/              adapters over ctx: the `prefs` store and the bridge
  flows/             workspaces, projects, convert
  ui/                titlebar pills, composer pill, commands, slots, dialogs + form model, settings,
                     strip, catalogs, styles, icons, keybinds, display formatting
test/                node:test suites for the pure layers
docs/                architecture, limitations, roadmap, port notes, validation script
```

Layers and the reason for each boundary: [docs/ARCH.md](docs/ARCH.md).

## Commands

| Command | What it does |
| --- | --- |
| `npm ci` | Installs the pinned toolchain (`@opencode/plugin` 2.4.6, Vite 7, Solid, Effect 4). |
| `npm run build` | `vite build` through the `gui()` preset: one CJS bundle at `dist/gui-experimental.cjs`. Fails on imports the app does not provide. |
| `npx vite build --watch` | Rebuild loop for the local install above. |
| `npm run typecheck` | `tsc --noEmit` over `src`, `test` and `vite.config.ts`. |
| `npm test` | `node --test "test/**/*.test.ts"`; the pure layers only, no window and no app needed. |
| `npm run check` | `npm run typecheck && npm test`. |

## Documentation

- [docs/ARCH.md](docs/ARCH.md) — how the plugin fits the V2 API, its layers, the Ipc id and the
  decisions taken without the user.
- [docs/LIMITATIONS.md](docs/LIMITATIONS.md) — what the API cannot do and what the port cannot
  replicate.
- [docs/ROADMAP.md](docs/ROADMAP.md) — phases, their status and the verification record.
- [docs/PORT-NOTES.md](docs/PORT-NOTES.md) — what was reused from the Rune plugin and what was
  rewritten.
- [docs/PARITY.md](docs/PARITY.md) — row-by-row Rune ↔ V2 parity: identical, adapted, partial and
  impossible.
- [docs/VALIDATION.md](docs/VALIDATION.md) — the manual script for proving the port in the app.
- [STATUS.md](STATUS.md) — what is verified, what is not, and the decisions taken without the user.
- [CHANGELOG.md](CHANGELOG.md) — release notes.

## License

MIT, see [LICENSE](LICENSE). Not published anywhere yet.