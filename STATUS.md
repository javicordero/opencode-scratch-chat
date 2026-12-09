# Status

Scratch Chat for OpenCode Desktop V2, release 1.0.0 (2026-12-09). Windows, Node 24.22.3.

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
- **Also tested:** *Delete conversation* (destructive confirmation, busy guard, inside the root only,
  `session.remove`, `realpath` for junctions, `pendingDeletes` when locked) and the root group renamed
  to **"Scratch Chats"** (`project.list`/`project.update`, once per project, persistent —
  [`docs/PARITY.md`](docs/PARITY.md) has no "missing" rows).
- **Git:** release `1.0.0` in one commit on `main`, pushed to the public
  [GitHub repository](https://github.com/javicordero/opencode-scratch-chat) (`origin`); 52 files in
  the release commit.

## Rune parity

Ported: exact English and Spanish copy, no subtitles, no "draft/borrador"; icons `prompt`,
`grid-plus`, `comment`, `folder-add-left`; shortcuts `mod+alt+shift+n` / `mod+alt+shift+m` /
`mod+shift+c` / `mod+shift+e` (new, project, convert, adopt), none for settings or delete — `ctrl+alt`
is AltGr on Windows and the composer eats the letter; rebindable in **Settings › Shortcuts**
(`settings.v3`); two titlebar items; conditional composer pill (convert inside the root, adopt at the
root, hidden with busy, and for adopt when `showActions` is off); adopt with rollback before the
move; a new-session toast; the settings page; delete; the group rename. Adapted: validation is pure
on change and asks the disk on submit (no live debounce).

## Not verified in the real app

The five flows (new chat, new project, convert, adopt, delete) and the group rename; store
persistence; `layout.draft`; the `vcs.init` 409; `experimental.fs.write`; `move` delivery and the
adopt rollback; delete's `realpath` and locked-folder queue; the Ipc with several windows; start-up
cost; the **2.4.5** app against the **2.4.6** SDK.

**Why:** the app was never launched; this is source reading plus unit tests. **To close it:** run
[`docs/VALIDATION.md`](docs/VALIDATION.md) §2 in a throwaway config root and record it in
[`docs/ROADMAP.md §Verification`](docs/ROADMAP.md#verification).

## Not done

- **npm publishing:** the source repository is public, but nothing is on npm; `npm publish` is the
  next phase.
- **A sidebar of its own:** V2 exposes four slots and no sidebar; the substitute is the titlebar and
  the palette.
- **The host's own animation** is not inherited; **`pendingDeletes` has no background retry**.
## Decisions taken without the user

1. Root `%LOCALAPPDATA%\Scratch Chat`, with the space, for continuity with Rune.
2. `git init` in the main process for the root, not `vcs.init`.
3. `os: ["windows"]`.
4. Ipc id derived from `ctx.id` (`<id>.fs`), so it follows the install's runtime plugin id.
5. No store migration from Rune. 6. `ToastPort` subset: `info` → `default`, no handle.

## Docs

[README](README.md) · [ARCH](docs/ARCH.md) · [PARITY](docs/PARITY.md) · [LIMITATIONS](docs/LIMITATIONS.md) ·
[ROADMAP](docs/ROADMAP.md) · [PORT-NOTES](docs/PORT-NOTES.md) · [VALIDATION](docs/VALIDATION.md) · [CHANGELOG](CHANGELOG.md)