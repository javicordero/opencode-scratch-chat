# Scratch Chat

English · [Español](README.es.md)

A GUI plugin for **OpenCode Desktop V2** that starts a conversation without a project of its own
and turns it into one when it earns it.

Source code and issues: [javicordero/opencode-scratch-chat](https://github.com/javicordero/opencode-scratch-chat) · npm: [opencode-scratch-chat](https://www.npmjs.com/package/opencode-scratch-chat).

## Why Scratch Chat

OpenCode is built around projects, and by default it wants one before the agent can start a
conversation. The usual workaround was to iterate in ChatGPT or Claude, craft the prompt, and then
carry it into OpenCode. Why not do the whole process in OpenCode?

Scratch Chat covers that gap: one shared scratch workspace, one folder per conversation, and a way
to turn a conversation into a project without losing context.

## What it does

- **New scratch chat.** Starts a conversation without an associated project.
- **New Project.** Asks for a name and a location, creates the folder and opens a new empty chat
  inside, ready to work.
- **Convert to Project.** Turns the open scratch chat into a project of its own. The conversation
  keeps its history, and nothing is deleted.
- Available in English and Spanish. The two session actions are also in a bar under the window.

Not every conversation needs to become a project: scratch chats stay as folders under the shared
root, and a project can be started at any time. Scratch Chat is open source (MIT).

## Demo

![Animated preview of Scratch Chat](docs/assets/teaser.gif)

![Current Scratch Chat UI: New scratch chat, New project and Convert to project](docs/assets/ui-overview.png)

The current plugin UI, with **New scratch chat**, **New project** and the **Convert to project**
button annotated.

## How it would look in OpenCode Rune

![Rune sidebar in the OpenCode Rune fork](docs/assets/rune-sidebar.png)

(Only a preview of how it would look in the OpenCode Rune fork: the fork lets you edit the native
UI, which goes further than a plugin. It does not represent the current plugin.)

## Actions and shortcuts

Everything is in the palette group **Scratch Chats**; the two session actions also sit in the strip
under the window.

| Action | Also on | Shortcut |
| --- | --- | --- |
| New scratch chat | Strip under the window | `Mod+Shift+N` |
| Start New Project | Strip under the window | `Mod+Shift+M` |
| Convert to Project | Composer pill | `Mod+Shift+E` |
| Scratch Chat Settings | Settings page | none |

`Mod` is Ctrl on Windows and Linux, and Cmd on macOS.

The composer pill is hidden while the conversation is busy. The conversation location menu adds
**Copy path**, and the settings page carries the root folder, the Git switch and the two shortcut
rows.

All three actions have default chords, and all of them can be rebound or cleared in
**Settings › Shortcuts** of the host; the rows in the plugin's settings page are read-only. The host
persists them in its own `settings.v3`, not in `opencode.json`. The defaults use `mod` (Ctrl on
Windows and Linux, Cmd on macOS) with `shift`, and none of them spells out `ctrl+alt`: on Windows
that is **AltGr**, and the composer consumes the letter before the shortcut sees it.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| Root folder | The OS data folder (see [Requirements](#requirements)) | Where scratch chats live. Created on first use; change it at any time. |
| Initialize Git in new projects | On | Runs `git init` when the New Project flow creates a folder. Off creates the folder without a repository. |
| New scratch chat and Convert to Project shortcut rows | — | Display only; change or clear the chords in Settings › Shortcuts. |

These preferences live in the plugin's own `prefs` store, not in `opencode.json`.

## Requirements

- **OpenCode Desktop V2** with the GUI plugin API. Built against the SDK `@opencode/plugin`
  **2.4.6** (from npm); the target app is **2.4.5**. The GUI API first appeared in 2.2.0. Pin the app
  version: there is no `apiVersion` and the contract is experimental.
- **Windows 10/11, macOS and Linux.** The plugin declares `os: ["windows", "macos", "linux"]`. The
  default data root is `%LOCALAPPDATA%\Scratch Chat` on Windows,
  `~/Library/Application Support/Scratch Chat` on macOS and `$XDG_DATA_HOME/Scratch Chat` on Linux
  (`~/.local/share/Scratch Chat` when `XDG_DATA_HOME` is unset); change it in Settings.
- **Git** on `PATH`. It initialises the root repository and the target of a conversion.
- **Node.js 20 or newer** to build the bundle (CI uses Node 24).

## Install

### Install with your AI agent

Copy this prompt into your AI agent:

```text
Install the Scratch Chat plugin for OpenCode Desktop: add "opencode-scratch-chat" to the plugins array in my global opencode.json (~/.config/opencode/opencode.json) and restart OpenCode.
```

**npm:** [opencode-scratch-chat](https://www.npmjs.com/package/opencode-scratch-chat) 1.0.0 is
published on npm:

```sh
npm install opencode-scratch-chat
```

The global `opencode.json` lives at `C:\Users\<you>\.config\opencode\opencode.json` on Windows and at
`~/.config/opencode/opencode.json` on macOS and Linux. Then list the plugin in that file (the app
reads `opencode.json(c)`, never `cli.json`):

```json
{
  "plugins": ["opencode-scratch-chat"]
}
```

Restart the app. **Settings › Extensions › Plugins** lists the plugin and whether it loaded.

**Local, for development:** build the bundle and point the app at the folder.

1. Build the bundle:

   ```sh
   npm ci
   npm run build
   ```

   This writes `dist/gui-experimental.cjs`, one CommonJS file.

2. Copy the bundle to a local plugin folder, for example
   `~/.config/opencode/plugins/local/gui-experimental.cjs`.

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
<root>/                          <- workspace root (changeable in Settings)
  .git/                          <- created once, no commits, no remote
  2026-12-08-chat/               <- one conversation
  2026-12-08-chat-2/
```

`<root>` is the OS data folder: `%LOCALAPPDATA%\Scratch Chat` on Windows,
`~/Library/Application Support/Scratch Chat` on macOS and `$XDG_DATA_HOME/Scratch Chat` on Linux
(`~/.local/share/Scratch Chat` when `XDG_DATA_HOME` is unset).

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

```sh
npm ci                  # pinned toolchain
npm run build           # vite build -> dist/gui-experimental.cjs
npx vite build --watch  # rebuild loop for a local install
npm run typecheck       # tsc --noEmit
npm test                # node --test "test/**/*.test.ts"
npm run check           # typecheck + test
```

CI runs `npm ci`, `npm run check` and `npm run build` on `windows-latest`, `ubuntu-latest` and
`macos-latest` with Node 24 ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)). Manual runs in
the app are verified on Windows only; macOS and Linux are pending manual validation.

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
