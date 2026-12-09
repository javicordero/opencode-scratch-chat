# Changelog

All notable changes to this plugin. The format follows [Keep a Changelog](https://keepachangelog.com/);
versions follow `package.json`.

## [0.1.0] - Unreleased

The port's foundation and its three flows. Still not installable: the plugin's GUI entry and its UI
components are being written, so the build does not produce a bundle.

### Added

- Package and toolchain for a GUI plugin of OpenCode Desktop V2: `@opencode/plugin` 2.4.6, the `gui()`
  Vite preset writing one CommonJS bundle to `dist/gui-experimental.cjs` and exporting it as
  `./gui-experimental`, strict TypeScript, `node --test`, and `npm run check`.
- `src/shared/paths.ts`: the pure path layer carried over from Rune — `slugify`,
  `workspaceName` (date plus slug, `-2`, `-3`… on collision), `isInsideRoot`, `samePath`,
  `joinPath`, `validateName`, `validateDirectory` and the Windows reserved device names.
- `src/shared/result.ts`: the `Result` type (`ok`/`value` or `ok`/`code`/`detail`) and its
  constructors, with Rune's error-code vocabulary.
- `src/shared/types.ts`: the ports the flows use — filesystem, settings, draft, sessions, server
  client, directory picker and toast.
- `src/shared/actions.ts`: the pure predicates that decide which conversation actions apply.
- `src/shared/ipc.ts` and `src/main/{main,fs,git}.ts`: a `ScratchFs` Ipc (`localAppData`, `exists`,
  `isDirectory`, `mkdirs`, `copyTree`, `removeTree`, `gitInit`) implemented in the main process with
  `node:fs` and `spawn("git", ["init"])`. Copies never overwrite, removals refuse a filesystem root,
  and every path must be absolute.
- `src/host/state.ts`: the settings store — root folder, conversation actions and default project
  location, declared with an Effect `Schema`.
- `src/host/bridge.ts`: the adapters that give the flows the sessions, client, draft, picker and
  toast they need.
- `src/flows/{workspaces,projects,convert}.ts`: the three use cases — a new scratch chat, a new
  project anywhere, and a conversion into a project folder — returning `Result` and never throwing.
- `src/ui/i18n.ts` and `src/ui/styles.ts`: the English and Spanish catalogs, and the stylesheet as
  one `sc-`-scoped CSS string.
- Documentation set: `README.md`, `docs/ARCH.md`, `docs/LIMITATIONS.md`, `docs/ROADMAP.md` and
  `docs/PORT-NOTES.md`.
- 111 unit tests across the pure layers (paths, actions, projects, convert, workspaces, the
  main-process filesystem, the store and the catalogs).

### Changed

- Nothing user-visible yet: no command, slot, settings page or dialog is registered.

### Notes

- **Experimental API.** The plugin targets the `@opencode/plugin/gui` API with no `apiVersion`,
  built against SDK 2.4.6 and the app 2.4.5. It may break between minors; pin the app version.
- **Not installable.** `npm run build` fails with `Could not resolve entry module "src/gui.tsx"` until
  the entry lands, and `npm run typecheck` currently fails in `src/host/bridge.ts` while that layer is
  mid-change. `npm test` passes.
- **Windows only.** Path rules and tests are Windows-first; no other platform has been run.
- Rune's sidebar rows, session menu entries, Adopt and Delete are not part of this version; see
  [docs/LIMITATIONS.md](docs/LIMITATIONS.md) and [docs/ROADMAP.md](docs/ROADMAP.md).