# Changelog

All notable changes to this plugin. The format follows [Keep a Changelog](https://keepachangelog.com/);
versions follow `package.json`.

## [0.1.0] - Unreleased

The first version of the V2 port: the three flows, the settings page, four commands, three slots and
both catalogs. Not published. The bundle builds and the unit suite passes; nothing has been run in
the app yet — see [docs/ROADMAP.md §Verification](docs/ROADMAP.md#verification) and
[`STATUS.md`](STATUS.md).

### Added

- Package and toolchain for a GUI plugin of OpenCode Desktop V2: `@opencode/plugin` 2.4.6, the `gui()`
  Vite preset writing one CommonJS bundle to `dist/gui-experimental.cjs` and exporting it as
  `./gui-experimental`, strict TypeScript, `node --test` and `npm run check`.
- `src/gui.tsx`: `Plugin.define({ stores, i18n, icons, os, setup, main })`. `setup` is synchronous and
  builds the settings port, the bridge, the flows and the UI registrations; `main` registers the
  filesystem Ipc.
- `src/shared/`: the pure layer — `Result` and its constructors, the path rules carried over from Rune
  (`slugify`, `workspaceName`, `isInsideRoot`, `samePath`, `joinPath`, `validateName`,
  `validateDirectory`, reserved device names), the conversation-action predicates, the port
  interfaces, and the `ScratchFs` Ipc contract (id `opencode-scratch-chat.fs`).
- `src/main/`: `localAppData`, `exists`, `isDirectory`, `mkdirs`, `copyTree`, `removeTree` and
  `gitInit` with `node:fs` and `spawn("git", ["init"])`. Copies never overwrite, removals refuse a
  filesystem root, and every path must be absolute.
- `src/host/`: the `prefs` settings store (`Store.global` with an Effect `Schema` for the root, the
  actions switch and the default project folder) and the bridge that implements the ports over `ctx`.
- `src/flows/`: a new scratch chat (root with one `.git`, dated folder name, project registered,
  draft opened), a new project anywhere (dialog, validation, `git init`, draft), and a conversion
  (copy, `git init`, one `session.move`, verified after the move; the source is never deleted).
- `src/ui/`: the four commands (`new`, `project`, `convert`, `settings`) with default keybinds, the
  `session.header` action, the `session.location.menu` rows, the strip under the window while the root
  is unset, the Settings page, the two dialogs with their pure form model, the English and Spanish
  catalogs, the stylesheet, one declared icon, and the display-only path formatting helpers.
- `os: ["windows"]`, so the host does not load the plugin where its filesystem half cannot run.
- Documentation set: `README.md`, `docs/ARCH.md`, `docs/LIMITATIONS.md`, `docs/ROADMAP.md` and
  `docs/PORT-NOTES.md`, plus the manual script in `docs/VALIDATION.md`.

### Changed

- The Rune plugin's sidebar rows become commands, a header button, location-menu rows and a window
  strip: V2 has no sidebar slot. Its `Process.RunAsync` filesystem layer becomes native `node:fs` in
  the main process behind Ipc, and its `Store.Value` + signal becomes a declared store.

### Notes

- **Experimental API.** The plugin targets the `@opencode/plugin/gui` API with no `apiVersion`, built
  against SDK 2.4.6 and the app 2.4.5. It may break between minors; pin the app version.
- **Windows only.** Declared, and every path rule and test is Windows-first.
- **Not verified in the app yet.** No flow has been run in a window, no bundle installed and no store
  survived a restart; [docs/VALIDATION.md](docs/VALIDATION.md) is the script that turns that around.
- **Not published.** F5 waits for the user's decision; the local install works without it.
- Rune's sidebar rows, session menu entries, Adopt, Delete and its settings "Show" action are not part
  of this version; see [docs/LIMITATIONS.md](docs/LIMITATIONS.md) and
  [docs/ROADMAP.md](docs/ROADMAP.md).