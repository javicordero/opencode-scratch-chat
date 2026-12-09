# Status

Scratch Chat for OpenCode Desktop V2, at port closure (2026-12-09). Windows, Node 24.22.3.

## Done and verified

- **Implemented:** `src/gui.tsx` (`Plugin.define({ stores, i18n, icons, os, setup, main })`),
  `src/shared/` (paths, actions, `Result`, ports, `ScratchFs` Ipc), `src/main/` (`node:fs` + `git init`
  by spawn), `src/host/` (`prefs` store, bridge), `src/flows/` (workspaces, projects, convert),
  `src/ui/` (commands, slots, dialogs + form model, settings page, window strip, catalogs, styles,
  icon, keybinds, formatting).
- **Tests:** `npm test` → 160 tests, 160 pass, 0 fail.
- **Type check:** `npx tsc --noEmit` → exit 0.
- **Build:** `npm run build` → exit 0. `dist/gui-experimental.cjs`, 47,056 bytes (13.29 kB gzip),
  24 modules, CommonJS; `solid-js`, `effect` and `@opencode/*` remain external requires, with no
  bundled copies.
- **Repository:** 7 local commits on `main`, no remote.

## Implemented, not verified in the real app

The three flows (F1 new scratch chat, F2 new project, F3 convert) and, with them:

- store persistence (`plugin.<id>.prefs` across a restart);
- `layout.draft` — whether the draft opens in the folder, and what happens when the folder is gone;
- `vcs.init` answering 409 inside another repository without touching the tree;
- `POST /api/experimental/fs/write` (not used by the plugin, but unexercised);
- the `delivery` semantics of `session.move` with a turn in progress;
- the `ScratchFs` Ipc with several windows open and one main entry;
- the bundle's start-up cost in a window;
- the **2.4.5** app running a bundle built against the **2.4.6** SDK; the installed app is 2.4.5.

**Why:** the app was never launched by this port; everything above is source reading plus unit tests.
**How to close it:** run [`docs/VALIDATION.md`](docs/VALIDATION.md) from §2, in a throwaway config
root, and record the outcome in [`docs/ROADMAP.md §Verification`](docs/ROADMAP.md#verification).

## Not done

- **F5, publishing:** not authorised; the plugin is not on npm and has no remote.
- **A sidebar substitute of its own:** the UI uses `session.header`, `session.location.menu` and the
  `window.bottom` strip; no `Panel` or `TitlebarItem` was built, and V2 has no sidebar slot.
- **Rune's Adopt and Delete:** only the pure predicates exist; no flow.
- **Rune's root project rename** to "Scratch Chats": not ported.

## Decisions taken without the user

1. Root `%LOCALAPPDATA%\Scratch Chat` (with the space), for continuity with Rune.
2. `git init` in the main process for the root, instead of `vcs.init`.
3. `os: ["windows"]` in the declarations.
4. Ipc id `opencode-scratch-chat.fs`, following the host's `<pluginId>[.<name>]` rule and the package
   name; renaming the package breaks it.
5. No store migration from Rune (`from` unused).
6. `ToastPort` as a subset: `info` maps to `default`; no `loading` variant or handle.

## Docs

[README](README.md) · [ARCH](docs/ARCH.md) · [LIMITATIONS](docs/LIMITATIONS.md) ·
[ROADMAP](docs/ROADMAP.md) · [PORT-NOTES](docs/PORT-NOTES.md) · [VALIDATION](docs/VALIDATION.md) ·
[CHANGELOG](CHANGELOG.md)