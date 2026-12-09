# Scratch Chat

Scratch Chat is a GUI plugin for OpenCode Desktop V2 (the `@opencode/plugin/gui` API) that turns
"start a scratch conversation" into one click. Every scratch chat gets a folder of its own under a
single workspace root that holds one `.git`, so the app shows one project ("Scratch Chats") while
each conversation works in its own directory. A second flow promotes a conversation into a real
project folder, and a third starts a real project anywhere.

> **Status: early port, not usable yet.** The pure layers, the three flows and the host adapters are
> in the tree; the entry and the UI components are still landing. See
> [docs/ROADMAP.md](docs/ROADMAP.md) for what exists and what is verified.

## What it does

- **New scratch session.** Creates `<root>\<YYYY-MM-DD>-<slug>` (a folder name from the date and the
  first prompt), makes sure the root and its single `.git` exist, registers the folder as a project
  and opens a new chat there. No dialog.
- **New project.** A dialog with a name and a location: one folder under an existing parent, a
  `git init` in it, the project registered and a new empty chat opened inside.
- **Convert to Project.** Copies the open scratch chat into a folder of its own, initialises a
  repository there and moves the session into it. The session id and history stay; the source folder
  is never deleted.
- Settings page (root folder, whether conversation actions are offered) and a command for each
  flow, in English and Spanish.

## Requirements

- **OpenCode Desktop V2** with the GUI plugin API. Developed against the SDK `@opencode/plugin`
  **2.4.6**; the app used as the target during the port is **2.4.5**. The GUI API first appeared in
  2.2.0. Pin the app version: there is no `apiVersion` and the contract is experimental (below).
- **Windows 10/11.** Paths, reserved device names and the tests are written for Windows; nothing
  else is verified.
- **Git** on `PATH`. It initialises the root repository and the target of a conversion.
- **Node.js 20 or newer** to build the bundle (tested with 24.22.3).

## Install for development

The plugin is not published. Load it from a local directory into the **global** config, because the
desktop app reads only `opencode.json(c)` and ignores `cli.json`:

```powershell
git clone <repo> scratch-chat-v2
cd scratch-chat-v2
npm ci
npm run build
```

`npm run build` writes `dist/gui-experimental.cjs`, the single CommonJS bundle that the plugin's
`./gui-experimental` export points at.

The app resolves a local plugin directory like this: if the directory has a `package.json` with a
`name` and an `exports` map, it resolves `./gui-experimental` through them; without them it loads
`gui-experimental.cjs` (or `.js`) **at the directory root**. This package declares
`"./gui-experimental": "./dist/gui-experimental.cjs"`, so a directory that holds this
`package.json` resolves the bundle directly; a directory that only holds the file needs its name at
the root. The copy below does the latter:

```powershell
$dir = "$env:USERPROFILE\.config\opencode\plugins\local"
New-Item -ItemType Directory -Force $dir | Out-Null
Copy-Item dist\gui-experimental.cjs $dir
```

Then add the directory to the global config at `%USERPROFILE%\.config\opencode\opencode.json`:

```json
{
  "plugins": ["./plugins/local"]
}
```

Restart the app (a window cannot supply main-process code, so the `main` part only loads when the
server plugin list is read). Afterwards, every rebuild reloads the plugin's GUI in every window and
in the main process; the server entry does not restart. **Settings > Extensions > Plugins** lists
the plugin and whether it loaded; a `setup` that throws only shows up there.

Until `src/gui.tsx` exists, `npm run build` fails with `Could not resolve entry module
"src/gui.tsx"` — the entry is one of the pending pieces.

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
  gui.tsx            entry that default-exports Plugin.define (pending)
  shared/            pure types, Result, path helpers, action predicates and the Ipc contract
  main/              main-process code behind Ipc: node:fs and git (no SDK UI imports)
  host/              adapters over ctx: the settings store, servers, client, layout, picker
  flows/             the three use cases on top of the ports
  ui/                i18n catalogs and the stylesheet; components and slots still landing
test/
  paths.test.ts      unit tests of src/shared/paths.ts (node:test)
docs/                architecture, limitations, roadmap, port notes
```

Layers and the reason for each boundary: [docs/ARCH.md](docs/ARCH.md).

## Commands

| Command | What it does |
| --- | --- |
| `npm ci` | Installs the pinned toolchain (`@opencode/plugin` 2.4.6, Vite 7, Solid, Effect 4). |
| `npm run build` | `vite build` through the `gui()` preset: one CJS bundle at `dist/gui-experimental.cjs`. Fails on imports the app does not provide. |
| `npx vite build --watch` | Rebuild loop for the local install above. |
| `npm run typecheck` | `tsc --noEmit` over `src`, `test` and `vite.config.ts`. |
| `npm test` | `node --test "test/**/*.test.ts"`; 111 tests, pure modules only, no window and no app needed. |
| `npm run check` | `npm run typecheck && npm test`. |

## Documentation

- [docs/ARCH.md](docs/ARCH.md) — how the plugin fits the V2 API and how the code is layered.
- [docs/LIMITATIONS.md](docs/LIMITATIONS.md) — what the API cannot do and what the port cannot
  replicate.
- [docs/ROADMAP.md](docs/ROADMAP.md) — phases and their status.
- [docs/PORT-NOTES.md](docs/PORT-NOTES.md) — what was reused from the Rune plugin and what was
  rewritten.
- [CHANGELOG.md](CHANGELOG.md) — release notes.

## License

MIT, see [LICENSE](LICENSE). Not published anywhere yet.