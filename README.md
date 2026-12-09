# Scratch Chat

English · [Español](README.es.md)

A GUI plugin for **OpenCode Desktop V2** that starts a conversation without a project of its own
and turns it into one when it earns it.

Source code and issues: [javicordero/opencode-scratch-chat](https://github.com/javicordero/opencode-scratch-chat) · npm: [opencode-scratch-chat](https://www.npmjs.com/package/opencode-scratch-chat).

> **Status: implemented and published on npm, not yet run in the app.** The entry, the flows, the
> host adapters and the UI are in the tree, and the build and the unit suite are green. What is and
> is not verified is in [`STATUS.md`](STATUS.md), with the run record in
> [`docs/ROADMAP.md` §Verification](docs/ROADMAP.md#verification) and the manual script in
> [`docs/VALIDATION.md`](docs/VALIDATION.md).

## Why Scratch Chat

OpenCode is built around projects, and by default it wants one before the agent can start a
conversation. The usual workaround was to iterate in ChatGPT or Claude, craft the prompt, and then
carry it into OpenCode. Why not do the whole process in OpenCode?

Scratch Chat covers that gap: one shared scratch workspace, one folder per conversation, and a way
to turn a conversation into a project without losing context.

## What it does

- **New scratch chat.** Creates `<root>\<YYYY-MM-DD>-<slug>` (the local date and a slug of the
  prompt, `chat` when there is none), makes sure the root and its single `.git` exist, and opens a
  new chat in that folder. No dialog. The app shows the root as one project, **Scratch Chats**,
  while every conversation works in its own directory.
- **New Project.** A dialog with a name and a location: one folder under an existing parent, a
  `git init` in it (on by default; the server's `vcs.init` is the fallback), and a new empty chat
  opened inside.
- **Convert to Project.** Copies the open scratch chat into a folder of its own, initialises a
  repository there and moves the session into it. The session id and history stay; the source
  folder is never deleted.
- **Convert to project… (adopt).** Moves a conversation that was started at the root itself into a
  folder of its own, keeping its id and history.
- English and Spanish catalogs, and a strip under the window with the two session actions.

Not every conversation needs to become a project: scratch chats stay as folders under the shared
root, and a project can be started at any time. Scratch Chat is open source (MIT).

## Demo

Video coming soon: `docs/assets/demo.mp4`.

![Current Scratch Chat UI: New scratch chat, New project and Convert to project](docs/assets/ui-overview.png)

The current plugin UI, with **New scratch chat**, **New project** and the **Convert to project**
button annotated.

## How it would look in OpenCode Rune

![Rune sidebar in the OpenCode Rune fork](docs/assets/rune-sidebar.png)

This is ONLY a proof of how it would look in the OpenCode Rune fork: the fork lets you edit the
native UI, which goes further than a plugin. It does NOT represent the current plugin.

## Actions and shortcuts

Everything is in the palette group **Scratch Chats**; the two session actions also sit in the strip
under the window.

| Action | Also on | Shortcut (Windows) |
| --- | --- | --- |
| New scratch chat | Strip under the window | `Ctrl+Alt+Shift+N` |
| Start New Project | Strip under the window | `Ctrl+Alt+Shift+M` |
| Convert to Project | Composer pill (inside a scratch folder) | `Ctrl+Shift+C` |
| Convert to project… (adopt) | Composer pill (at the root) | `Ctrl+Shift+E` |
| Scratch Chat Settings | Settings page | none |

The composer pill is hidden while the conversation is busy. The conversation location menu adds
**Copy path**, and the settings page carries the root folder, the Git switch and the two shortcut
rows.

All four actions have default chords, and all of them can be rebound or cleared in
**Settings › Shortcuts** of the host; the rows in the plugin's settings page are read-only. The host
persists them in its own `settings.v3`, not in `opencode.json`. The defaults use `mod` (Ctrl on
Windows) with an extra `shift`: `Ctrl+Alt` is **AltGr** on Windows, and the composer consumes the
letter before the shortcut sees it, so the extra shift keeps the chord out of the plain AltGr space.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| Root folder | `%LOCALAPPDATA%\Scratch Chat` | Where scratch chats live. Created on first use; change it at any time. |
| Initialize Git in new projects | On | Runs `git init` when the New Project flow creates a folder. Off creates the folder without a repository. |
| New scratch chat and Convert to Project shortcut rows | — | Display only; change or clear the chords in Settings › Shortcuts. |

These preferences live in the plugin's own `prefs` store, not in `opencode.json`.

## Requirements

- **OpenCode Desktop V2** with the GUI plugin API. Built against the SDK `@opencode/plugin`
  **2.4.6** (from npm); the target app is **2.4.5**. The GUI API first appeared in 2.2.0. Pin the app
  version: there is no `apiVersion` and the contract is experimental.
- **Windows 10/11.** The plugin declares `os: ["windows"]` and its path rules, filesystem work and
  tests are Windows-first; the host does not load it elsewhere.
- **Git** on `PATH`. It initialises the root repository and the target of a conversion.
- **Node.js 20 or newer** to build the bundle (CI uses Node 24).

## Install

**npm:** [opencode-scratch-chat](https://www.npmjs.com/package/opencode-scratch-chat) 1.0.0 is
published on npm:

```powershell
npm install opencode-scratch-chat
```

Then list it in `%USERPROFILE%\.config\opencode\opencode.json` (the app reads `opencode.json(c)`,
never `cli.json`):

```json
{
  "plugins": ["opencode-scratch-chat"]
}
```

Restart the app. **Settings › Extensions › Plugins** lists the plugin and whether it loaded.

**Local, for development:** build the bundle and point the app at the folder.

1. Build the bundle:

   ```powershell
   npm ci
   npm run build
   ```

   This writes `dist/gui-experimental.cjs`, one CommonJS file.

2. Copy the bundle to a local plugin folder, for example
   `%USERPROFILE%\.config\opencode\plugins\local\gui-experimental.cjs`.

3. Point the app's config at that folder:

   ```json
   {
     "plugins": ["./plugins/local"]
   }
   ```

   [`examples/opencode.json`](examples/opencode.json) has the same shape.

4. Restart the app. **Settings › Extensions › Plugins** lists the plugin and whether it loaded.

A local plugin directory resolves through its `package.json` when it has a `name` and an `exports`
map (this package exports `./gui-experimental`); without one, the host loads `gui-experimental.cjs`
at the directory root. For a run that does not touch your real configuration,
[`docs/VALIDATION.md`](docs/VALIDATION.md) shows how to point `OPENCODE_CONFIG_DIR` at a throwaway
config root.

## How it lays out your files

```text
%LOCALAPPDATA%\Scratch Chat\     <- workspace root (changeable in Settings)
  .git\                          <- created once, no commits, no remote
  2026-12-08-chat\               <- one conversation
  2026-12-08-chat-2\
```

- The folder name is `<YYYY-MM-DD>-<slug>`: the local date and a slug of the prompt (`chat` when
  none is given), with `-2`, `-3`… when the name is taken.
- The plugin writes **only** `.git` and conversation folders at the root: no `AGENTS.md`, no
  `.gitignore`, no marker file.
- **This is an organizational separation, not a security sandbox.** One root means one git
  worktree: file tools and the shell can reach every folder underneath it, and an `AGENTS.md` at
  the root applies to every chat. See [`docs/LIMITATIONS.md`](docs/LIMITATIONS.md).

## Experimental API, no contract

The GUI plugin API is experimental: the export is named `gui-experimental` for that reason. There is
no `apiVersion` field, no signature, no sandbox and no permission model; the bundle is evaluated in
every window and once in the desktop main process with full Node and Electron access. The API has
already broken between minors (2.4.0 removed two icon names and restricted `System.open`). Treat an
app update as a possible breaking change, pin the version, and re-check the plugin list after
updating. The full list is in [`docs/LIMITATIONS.md`](docs/LIMITATIONS.md).

## Development

```powershell
npm ci                  # pinned toolchain
npm run build           # vite build -> dist/gui-experimental.cjs
npx vite build --watch  # rebuild loop for a local install
npm run typecheck       # tsc --noEmit
npm test                # node --test "test/**/*.test.ts"
npm run check           # typecheck + test
```

CI runs `npm ci`, `npm run check` and `npm run build` on `windows-latest`
([`.github/workflows/ci.yml`](.github/workflows/ci.yml)).

### Repository layout

```text
src/
  gui.tsx            entry: Plugin.define({ stores, i18n, icons, os, setup, main })
  shared/            pure types, Result, paths, action predicates, Ipc contract
  main/              main-process code behind Ipc: node:fs and git
  host/              adapters over ctx: the prefs store and the bridge
  flows/             workspaces, projects, convert, group
  ui/                commands, pill, slots, dialogs, settings, strip, catalogs, styles,
                     icons, keybinds, formatting
test/                node:test suites for the pure layers
docs/                architecture, limitations, roadmap, port notes, validation script
```

Layers and the reason for each boundary: [`docs/ARCH.md`](docs/ARCH.md).

## Documentation

| Document | What it covers |
| --- | --- |
| [`docs/ARCH.md`](docs/ARCH.md) | How the plugin fits the V2 API, its layers and the Ipc id |
| [`docs/LIMITATIONS.md`](docs/LIMITATIONS.md) | What the API cannot do and what the port cannot replicate |
| [`docs/ROADMAP.md`](docs/ROADMAP.md) | Phases, status and the verification record |
| [`docs/PORT-NOTES.md`](docs/PORT-NOTES.md) | What was reused from the Rune plugin and what was rewritten |
| [`docs/PARITY.md`](docs/PARITY.md) | Row-by-row Rune ↔ V2 parity |
| [`docs/VALIDATION.md`](docs/VALIDATION.md) | The manual script for proving the port in the app |
| [`STATUS.md`](STATUS.md) | What is verified, what is not, and decisions taken |
| [`CHANGELOG.md`](CHANGELOG.md) | Release notes |

## License

MIT, see [LICENSE](LICENSE).
