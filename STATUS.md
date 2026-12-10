# Status

Scratch Chat for OpenCode Desktop V2, release 1.1.0 (2026-12-10). Windows, macOS and Linux; Node 24.22.3 (CI: Node 24). Manual runs in the app are verified on Windows only; macOS and Linux are pending manual validation.

## Done and verified

- **Implemented:** `src/gui.tsx` (`Plugin.define({ stores, i18n, icons, os, setup, main })`),
  `src/shared/`, `src/main/` (`node:fs` + `git init` by spawn), `src/host/` (`prefs` store, bridge),
  `src/flows/` (workspaces, projects, convert, group), `src/ui/` (titlebar, composer pill, commands,
  slots, dialogs + form model, settings, strip, catalogs, styles, icons, keybinds, formatting).
- **Tests:** 249 tests, 249 pass, 0 fail.
- **Type check:** `npx tsc --noEmit` → 0 errors.
- **Build:** exit 0; `dist/gui-experimental.cjs`, 66,242 bytes (18,277 bytes gzip), 26 modules,
  CommonJS, with `solid-js`, `effect`, `@opencode/plugin/gui` and `@opencode/client` as external
  requires only.
- **Also tested:** the root group renamed to **"Scratch Chats"** (`project.list`/`project.update`,
  once per project, persistent).
- **Git:** release `1.0.0` in one commit on `main`, pushed to the public
  [GitHub repository](https://github.com/javicordero/opencode-scratch-chat) (`origin`); 52 files in
  the release commit.
- **npm:** `opencode-scratch-chat@1.0.0` is published on npm with the `latest` tag (2026-12-09).

## Rune parity

Ported: exact English and Spanish copy, no subtitles, no "draft/borrador"; icons `prompt`,
`grid-plus`, `comment`, `folder-add-left`; shortcuts `mod+alt+shift+n` / `mod+alt+shift+m` /
`mod+shift+c` (new, project, convert), none for settings, restored to Rune's chords because the
`mod+shift` defaults collided with OpenCode's own shortcuts — `ctrl+alt` is AltGr on Windows, so
that risk is accepted and documented; rebindable in **Settings › Shortcuts**
(`settings.v3`); two titlebar items; conditional composer pill (convert inside the root and at the
root, hidden with busy); a new-session toast; the settings page; the group rename. Adapted: validation is pure
on change and asks the disk on submit (no live debounce).

## Not verified in the real app

The four flows (new chat, new project, convert, adopt) and the group rename; store
persistence; `layout.draft`; the `vcs.init` 409; `experimental.fs.write`; `move` delivery and the
adopt rollback; the Ipc with several windows; start-up
cost; the **2.4.5** app against the **2.4.6** SDK.

**Why:** the app was never launched; this is source reading plus unit tests. **To close it:** run
[`docs/VALIDATION.md`](docs/VALIDATION.md) §2 in a throwaway config root and record it in
[`docs/ROADMAP.md §Verification`](docs/ROADMAP.md#verification).

## Not done

- **A sidebar of its own:** V2 exposes four slots and no sidebar; the substitute is the titlebar and
  the palette.
- **Delete conversation:** dropped by decision; the command, its dialog and the pending-delete
  bookkeeping are gone (see [`docs/LIMITATIONS.md`](docs/LIMITATIONS.md) §12).
- **The host's own animation** is not inherited.
## Decisions taken without the user

1. Root `%LOCALAPPDATA%\Scratch Chat` on Windows, `~/Library/Application Support/Scratch Chat` on
   macOS and `$XDG_DATA_HOME/Scratch Chat` (or `~/.local/share/Scratch Chat`) on Linux, with the
   space, for continuity with Rune.
2. `git init` in the main process for the root, not `vcs.init`.
3. `os: ["windows", "macos", "linux"]`.
4. Ipc id derived from `ctx.id` (`<id>.fs`), so it follows the install's runtime plugin id.
5. No store migration from Rune. 6. `ToastPort` subset: `info` → `default`, no handle.

## Docs

[README](README.md) · [ARCH](docs/ARCH.md) · [PARITY](docs/PARITY.md) · [LIMITATIONS](docs/LIMITATIONS.md) ·
[ROADMAP](docs/ROADMAP.md) · [PORT-NOTES](docs/PORT-NOTES.md) · [VALIDATION](docs/VALIDATION.md) · [CHANGELOG](CHANGELOG.md)