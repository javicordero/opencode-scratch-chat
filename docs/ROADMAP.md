# Roadmap

The phases come from the port plan: `C:\Users\Usuario\Desktop\opencode-rune-plugins\PORT-V2.md`
(outside this repository; §6 holds the acceptance criteria this table refers to). Status is what
this repository can show, not what is intended, and every build or test result belongs to
[Verification](#verification) below.

| Phase | Deliverable | Status | Evidence |
| --- | --- | --- | --- |
| **F0** Preparation (blocking) | Ipc spike with `node:fs` in `main`; `git init` by spawn; repo public; minimum version fixed | **Done** | `src/shared/ipc.ts`, `src/main/{main,fs,git}.ts` and `test/ipc.test.ts`/`test/main-fs.test.ts`; the entry and bundle follow from it. |
| **F1** New scratch session | Settings store, root resolution, `mkdirs`, one `.git` at the root, free folder name, `location.get`, `layout.draft` | **Implemented — pending verification in the app** | `host/state.ts`, `host/bridge.ts`, `flows/workspaces.ts`, the `new` command, the settings page. Logic tests in `test/workspaces.test.ts`; manual run in `docs/VALIDATION.md`. |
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

The final build, type-check and test results are recorded **here at project closure**; the phase
table above says "implemented" for code that exists and passes the unit suite, not for a manual run.
The manual script is [`docs/VALIDATION.md`](VALIDATION.md) — its §0 status predates the entry and is
superseded by this section.

At the time of writing: `npm run typecheck` is clean and the unit suite passes; the production build
stops because `src/host/bridge.ts` imports `@opencode/client/promise`, which is not one of the
modules the app provides to GUI bundles (the whitelist is `effect`, `@opencode/plugin/gui`,
`@opencode/plugin/rpc`, `@opencode/schema/rpc`, `@opencode/client`, `@opencode/client/effect`,
`solid-js*` and the window-only UI modules). That import is the remaining item before a bundle
exists. Nothing has been run in the real app yet.

## Open decisions

1. **Publish or not.** F5 stays closed until the user says otherwise.
2. **Adopt and Delete.** Rune has both; the port has the pure predicates for Adopt
   (`src/shared/actions.ts`) and no flow. See [LIMITATIONS.md](LIMITATIONS.md) §12.
3. **Root project rename.** Rune renamed the root to "Scratch Chats"; the port does not, and
   `project.update` is the endpoint for it.
4. **Two implementations.** Keeping Rune 1.x and this port alive in parallel means double bugs,
   double i18n and double tests; the plan (§10) asks for a freeze or a replacement.

## Next steps

1. Replace the disallowed `@opencode/client/promise` import and produce `dist/gui-experimental.cjs`.
2. Run `docs/VALIDATION.md` from §2, in a throwaway config root, and record the outcome here.
3. Decide on F5 once the four flows have been seen working.