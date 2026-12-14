# Changelog

All notable changes to this plugin. The format follows [Keep a Changelog](https://keepachangelog.com/);

## [Unreleased]

## [2.1.2] - 2026-12-14

### Changed

- Documentation only: `chmod` is listed among the tools the Linux in-app update requires, and
  the compatibility comment in `plugin.toml` with the matching notes now state that the update
  flow is verified live on Linux (2.0.0 -> 2.1.0 and 2.1.1) and not yet tested live on Windows.
- Version 2.1.2 in `plugin.toml`, `package.json`, `package-lock.json`, the README badges and
  `src/updates.js` (`LOCAL_VERSION`).

No functional changes.

## [2.1.1] - 2026-12-14

### Fixed

- After an installer failure whose restore succeeded, the failed row now keeps and shows the backup
  path the ready row promised, instead of leaving the copy under `<PluginDataDir>/backups/`
  orphaned.
- Restore now makes the plugin tree owner-writable (`chmod -R u+rwX`) before removing it, and
  aborts untouched when that fails: a read-only plugin folder is no longer half-deleted or left
  with an empty `src/` or `locales/`. The backup's `cp -a` then restores the complete tree and
  its original modes.

### Changed

- Version 2.1.1 in `plugin.toml`, `package.json` and the README badges. The installed version is a
  constant in `src/updates.js`; a test keeps it in step with the manifest and the package.

## [2.1.0] - 2026-12-14

### Added

- A manual **Check for updates** row on the plugin settings page. One press compares the installed
  version with the published `package.json`; a newer release can be downloaded (fixed
  `scratch-chat.zip` plus `SHA256SUMS`), verified against the checksum, its manifest, duplicate or
  oversized entries and the system tools it needs, and installed only after a confirmation that
  names the version and the backup path. The current
  folder is backed up first and restored if the installer fails; the row then asks the user to
  restart OpenCode (Restart menu, or close and reopen it) and approve the trust prompt / select
  Enable. The plugin never restarts or closes the app and never promises a reload or a silent
  update; Windows is gated with a manual-install message until its PowerShell path is verified.
- `scripts/pack.py --fixed-name` writes the versioned archive, the fixed `scratch-chat.zip` and
  `SHA256SUMS` from the same bytes; the install scripts stay in the payload for the in-app
  installer. The three-file release steps are in [docs/RELEASING.md](docs/RELEASING.md).
- The `network` capability in `plugin.toml`. The host gates `Http.FetchAsync` behind it and
  installed plugins are default-deny.

### Changed

- Version 2.1.0 in `plugin.toml`, `package.json` and the README badges. The installed version is a
  constant in `src/updates.js`; a test keeps it in step with the manifest and the package.

## [2.0.0] - 2026-12-14

- Adopt the native Rune plugin for OpenCode Desktop, retaining its UI, actions and workspace layout.
- Declare contract 1.20 permissions and support dev, beta and stable installation profiles.
- Avoid duplicate startup filesystem work and session-list reads after group naming settles.
- Check both entry points and stage runtime files for headless Desktop validation.

## [1.2.2] - Electron

Final Electron line; source preserved on `legacy/electron`.

## [1.2.1] - 2026-12-10

### Changed

- Default shortcuts restored to Rune's chords: `Mod+Alt+Shift+N` for a new scratch chat,
  `Mod+Alt+Shift+M` for Start New Project and `Mod+Shift+C` for Convert to Project. The
  platform-neutral `Mod+Shift+N/M/E` defaults collided with OpenCode's own shortcuts. On
  Windows/Linux `Ctrl+Alt` is AltGr on many layouts, so those chords can be swallowed or type a
  character there, and `Option+Shift` can be a dead key on macOS; the risk is accepted and they
  stay rebindable in **Settings › Shortcuts**.

## [1.2.0] - 2026-12-10

Scratch Chat runs on Windows, macOS and Linux: portable paths, an OS-specific data folder, a more
robust Git lookup and a CI matrix on all three. Tests and the build run on all three in CI; manual
runs in the app are still verified on Windows only.

### Added

- **macOS and Linux support.** The plugin declares `os: ["windows", "macos", "linux"]`, so the host
  loads it on all three desktop platforms. The default data root follows the OS:
  `%LOCALAPPDATA%\Scratch Chat` on Windows, `~/Library/Application Support/Scratch Chat` on macOS and
  `$XDG_DATA_HOME/Scratch Chat` on Linux (`~/.local/share/Scratch Chat` when `XDG_DATA_HOME` is
  unset); it is still changeable in Settings.
- POSIX path handling in the pure path rules and the main-process filesystem work, alongside the
  existing Windows rules. The rules are built per platform (`createPathRules`), so the separator,
  case folding (also on macOS, whose default filesystem is case-insensitive) and drive/UNC handling
  follow the host.
- The CI matrix runs `npm ci`, `npm run check` and `npm run build` on `windows-latest`,
  `ubuntu-latest` and `macos-latest` with Node 24.
- Platform-aware tests: `test/paths.platform.test.ts`, `test/paths.webview.test.ts`,
  `test/dialog-model.webview.test.ts`, `test/main-fs.platform.test.ts`, `test/git.test.ts` and
  `test/keybinds.test.ts` exercise win32, darwin and linux from any host OS.

### Changed

- Platform-neutral default shortcuts: `Mod+Shift+N` for a new scratch chat, `Mod+Shift+M` for Start
  New Project and `Mod+Shift+E` for Convert to Project (`Mod` is Ctrl on Windows and Linux and Cmd on
  macOS); Settings has no shortcut.
- **Git is found and run more robustly.** The executable is looked up in the usual per-OS install
  locations first (a GUI launch on macOS does not inherit the Homebrew PATH), each command is
  bounded by a 15-second timeout and never prompts for input, and a git older than 2.28 (no
  `init -b`) falls back to `git init` plus `symbolic-ref HEAD refs/heads/main`.

### Fixed

- **Path validation in the webview.** The app window has no `process`, so the plugin now reads the
  platform from the browser's own hints (`navigator.platform`, `userAgentData.platform`,
  `userAgent`) instead of assuming Windows; a `C:\...` location is read with Windows rules and a
  `/...` one with POSIX rules in the same window.

## [1.1.0] - 2026-12-10

Convert is one action instead of two, and the README becomes the product page: narrative, demo,
install prompt for an AI agent, and updated status.

### Added

- `src/flows/conversion.ts`: the single Convert entry. It reads the routed conversation and decides
  the variant: a chat folder inside the scratch root is copied (keeping its scratch history) and the
  root conversation itself is moved into its own folder. The dialog only sees this facade.
- `src/flows/destination.ts`: the destination policy both variants share. An existing destination is
  reused only when it is empty (a non-empty one is refused with `target.exists`), a repository is
  created only when the destination is not already inside a Git work tree, and the rollback rules
  are the same for copy and move.
- `test/conversion.test.ts` and `test/destination.test.ts`, plus the extended convert, workspace,
  fs and IPC suites.
- README: a Demo section with the animated teaser (`docs/assets/teaser.gif`) and the UI screenshot,
  and an "Install with your AI agent" prompt next to the npm install command, in English and
  Spanish.

### Changed

- **Convert is one action.** The separate *Adopt* command, dialog, composer pill and palette entry
  are gone: *Convert to project…* now handles both a chat folder (copy) and the root conversation
  (move), with one dialog that asks for the same name and location in both cases.
- Four commands instead of five, and the adopt shortcut (`mod+shift+e`) is retired; Convert keeps
  `mod+shift+c`.
- The Convert copy now validates its destination against the root in both directions (the root
  itself, a folder under it or an ancestor that would wrap it) and seeds the repository only when
  needed.
- **README rewritten** with the product narrative (*Why Scratch Chat*, *What it does*, *How it lays
  out your files*), the demo, the AI install prompt and the npm status; `README.es.md` mirrors it.
- Documentation refreshed to match: `STATUS.md`, `docs/ARCH.md`, `docs/PARITY.md`,
  `docs/LIMITATIONS.md`, `docs/ROADMAP.md`, `docs/VALIDATION.md` and `docs/PORT-NOTES.md`.
- The partial-copy message now says the folder could not be copied completely, without implying
  that the rest of the conversion ran.

### Removed

- The *Adopt into workspace…* action as a separate entry point: its behavior lives inside Convert.

## [1.0.0] - 2026-12-09

The first version of the V2 port: the three flows plus adopt, the settings page, five commands, the
titlebar and composer surfaces and both catalogs. Published on npm as `opencode-scratch-chat@1.0.0`
(`latest`). The bundle builds and the unit suite passes; nothing has been run in the app yet — see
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
  interfaces, and the `ScratchFs` Ipc contract (id `<ctx.id>.fs`).
- `src/main/`: `localAppData`, `exists`, `isDirectory`, `mkdirs`, `copyTree`, `removeTree` and
  `gitInit` with `node:fs` and `spawn("git", ["init"])`. Copies never overwrite, removals refuse a
  filesystem root, and every path must be absolute.
- `src/host/`: the `prefs` settings store (`Store.global` with an Effect `Schema` for the root, the
  actions switch and the default project folder) and the bridge that implements the ports over `ctx`.
- `src/flows/`: a new scratch chat (root with one `.git`, dated folder name, project registered,
  draft opened), a new project anywhere (dialog, validation, `git init`, draft), a conversion (copy,
  `git init`, one `session.move`, verified after the move; the source is never deleted), adopt (a
  conversation at the root moved into its own folder, with rollback before the move) and the
  root group renamed to "Scratch Chats" once per project (`bookkeeping.renamed`).
- `src/ui/`: five commands (`new`, `project`, `convert`, `adopt`, `settings`), two `TitlebarItem`s,
  the conditional `ComposerPill`, the conversation location menu, the strip under the window while the
  root is unset, the Settings page, the two dialogs with their pure form model, the English and
  Spanish catalogs, the stylesheet, the declared icons, and the display-only path formatting helpers.
- `os: ["windows"]`, so the host does not load the plugin where its filesystem half cannot run.
- Documentation set: `README.md`, `docs/ARCH.md`, `docs/PARITY.md`, `docs/LIMITATIONS.md`,
  `docs/ROADMAP.md`, `docs/PORT-NOTES.md`, `STATUS.md`, plus the manual script in
  `docs/VALIDATION.md`.

### Changed

- **Rune parity.** The exact English and Spanish copy is reused, dialogs carry no subtitles and
  "draft/borrador" appears nowhere in the UI. The icons are Rune's (`prompt`, `grid-plus`, `comment`,
  `folder-add-left`).
- **Shortcuts:** `mod+alt+shift+n` for a new scratch chat, `mod+alt+shift+m` for a new project,
  `mod+shift+c` for a conversion and `mod+shift+e` for adopt, with none for settings. They are
  rebindable in **Settings › Shortcuts** and persist in the host's `settings.v3`, not in
  `opencode.json`. `ctrl+alt` is deliberately avoided: on Windows it is **AltGr**, and the input
  composer consumes the letter before the chord reaches the command (observed in Rune).
- **Entry points.** The sidebar rows become two titlebar items and the palette, and the conversation
  action becomes a `ComposerPill`: *Convert to Project…* inside a scratch folder, *Adopt into
  workspace…* at the root, hidden while the session is busy. A new session reports a toast.
- **Settings page** carries Rune's `comment` icon and informational shortcut rows.
- **Validation.** Rune's live, debounced field validation is not reproduced: the form validates purely
  on change and asks the disk on submit.
- The filesystem is native `node:fs` in the main process behind Ipc (Rune shelled out to
  `cmd.exe`/`robocopy`), and Rune's `Store.Value` + signal is a declared store.

### Removed

- **Delete conversation.** The command, its confirmation dialog, the `delete.*` error codes and the
  pending-delete bookkeeping are not part of this release: the flow was dropped by decision (see
  [`docs/LIMITATIONS.md`](docs/LIMITATIONS.md) §12). Deleting a chat is the host's own job.

### Not ported

A sidebar of the plugin's own (V2 exposes four slots and no sidebar) and an animation of its own. The
root is still created on first use, not at start-up. Each is recorded in
[`docs/PARITY.md`](docs/PARITY.md).

### Notes

- **Experimental API.** The plugin targets the `@opencode/plugin/gui` API with no `apiVersion`, built
  against SDK 2.4.6 and the app 2.4.5. It may break between minors; pin the app version.
- **Windows only.** Declared, and every path rule and test is Windows-first.
- **Not verified in the app yet.** No flow has been run in a window, no bundle installed and no store
  survived a restart; [`docs/VALIDATION.md`](docs/VALIDATION.md) is the script that turns that around.
- **Published on npm.** `opencode-scratch-chat@1.0.0` is on npm with the `latest` tag (2026-12-09);
  the source is public on GitHub.