# Roadmap

The phases come from the port plan: `C:\Users\someone\Desktop\opencode-rune-plugins\PORT-V2.md`
(outside this repository; §6 holds the acceptance criteria this table refers to). Status is what
this repository can show, not what is intended, and every build or test result belongs to
[Verification](#verification) below.

| Phase | Deliverable | Status | Evidence |
| --- | --- | --- | --- |
| **F0** Preparation (blocking) | Ipc spike with `node:fs` in `main`; `git init` by spawn; repo public; minimum version fixed | **Done** | `src/shared/ipc.ts`, `src/main/{main,fs,git}.ts` and `test/ipc.test.ts`/`test/main-fs.test.ts`; the entry and bundle follow from it. |
| **F1** New scratch chat | Settings store, root resolution, `mkdirs`, one `.git` at the root, free folder name, `location.get`, `layout.draft` | **Implemented — pending verification in the app** | `host/state.ts`, `host/bridge.ts`, `flows/workspaces.ts`, the `new` command, the settings page. Logic tests in `test/workspaces.test.ts`; manual run in `docs/VALIDATION.md`. |
| **F2** New project | Dialog with name and folder (`dialogs.open` + `ctx.desktop.pick`), validation, `git init`, register, empty draft | **Implemented — pending verification in the app** | `flows/projects.ts`, `ui/dialog-model.ts`, `ui/dialogs.tsx`; tests in `test/projects.test.ts` and `test/dialog-model.test.ts`. |
| **F3** Convert to Project | Plan, `busy` check, `copyTree`, `vcs.init`, `session.move`, verification, never-delete policy | **Implemented — pending verification in the app** | `flows/convert.ts`, the `session.header` and `session.location.menu` slots; tests in `test/convert.test.ts`. |
| **F4** Settings, i18n and the sidebar substitute | `SettingsPage`, inline `en`/`es`, commands with keybinds, header and location-menu actions | **Implemented — pending verification in the app** | `ui/{commands,settings,slots,window-bottom,i18n,styles,icons,keybinds}.ts(x)`, `test/i18n.test.ts`. |
| **F5** Polish and distribution | Final copy, README with the tested version, `npm publish` + `opencode plugin add`, install test on a clean machine | **Not started — not to be published** | Publication needs the user's express permission; the local install (`docs/VALIDATION.md`) works without it. |

The admitted cut is F0+F1+F2+F4: the "minimum port". F3 was kept; F5 waits for a decision on
publishing.

## Done means, per flow

- **F1:** the folder exists under the root, the project is registered, a draft opens inside it, the
  root has one `.git` and no nested ones, an existing name is never overwritten.
- **F2:** the folder exists, `.git` exists in it (or a parent repository was already there), the
  project shows in the host's sidebar, the draft opens empty, cancelling the picker creates nothing.
- **F3:** the session stays open, `location.directory` is the target, the tree is identical, an
  existing target is refused, and nothing is deleted after the 204.
- **F4:** the settings page opens and persists across restarts, the language switch works without a
  reload, the header and menu actions appear for a session inside the root and not in a draft.

## Verification

Results of the last run: the checks execute in CI on the three OS (`windows-latest`,
`ubuntu-latest`, `macos-latest`, Node 24); the app run is Windows so far.

| Check | Result |
| --- | --- |
| `npm test` | **160 tests, 160 pass, 0 fail** (`node --test "test/**/*.test.ts"`) |
| `npx tsc --noEmit` | exit 0, no output |
| `npm run build` | exit 0; `dist/gui-experimental.cjs`, **47,056 bytes** (13.29 kB gzip), **24 modules**, CommonJS |
| Bundle shape | one file; `solid-js`, `effect` and `@opencode/*` stay external requires, no bundled copies |
| Repository | 7 local commits on `main`, no remote |
| Cross-platform | `os: ["windows", "macos", "linux"]`; CI on the three OS. Manual app validation is Windows-only; macOS and Linux are **[pending]** |

The bundle builds and the pure layers pass. The app run is Windows so far; the same flows on
macOS and Linux are **[pending]**. The manual script is [`docs/VALIDATION.md`](VALIDATION.md) (its
§0 status predates the entry and is superseded by this section). Unverified on macOS and Linux:
the three flows, store persistence, `layout.draft`, the `vcs.init` 409, `experimental.fs.write`,
the `move` delivery semantics, the Ipc across several windows, the bundle's start-up cost, and
the 2.4.5 app against the 2.4.6 SDK. These are listed in [`STATUS.md`](../STATUS.md).

## Open decisions

1. **Publish or not.** F5 stays closed until the user says otherwise.
2. **Delete conversation.** Closed: dropped by decision. Rune has it; this port has no command,
   dialog or pending-delete bookkeeping, and no phase plans it. The move into a project is implemented as *Convert*'s root case. See
   [LIMITATIONS.md](LIMITATIONS.md) §12.
3. **Root project rename.** Closed: done. Rune renamed the root to "Scratch Chats"; the port does
   the same once per project through `project.list`/`project.update` (`src/flows/group.ts`,
   `bookkeeping.renamed`), and the rename persists.
4. **Two implementations.** Keeping Rune 1.x and this port alive in parallel means double bugs,
   double i18n and double tests; the plan (§10) asks for a freeze or a replacement.

## Next steps

1. Install `dist/gui-experimental.cjs` in a throwaway config root (`docs/VALIDATION.md` §3) and run
   the script from §2.
2. Record the outcome here, including the app version and every unverified item from
   [`STATUS.md`](../STATUS.md).
3. Decide on F5 once the four flows have been seen working.