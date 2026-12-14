# Scratch Chat 2.1 — native OpenCode Desktop

The target is [OpenCode Desktop](https://github.com/anomalyco/opencode/tree/52e68df38925cdf256a8ede4ee7786d0d72c983d/packages/desktop),
contract **1.20**. `types/` mirrors `plugins/opencode.d.ts`, `plugins/types/{plugin,ui}.d.ts`
and `plugins/plugin.schema.json` at that revision. `tooling.d.ts` supplies the optional Node
platform global for tests. TypeScript is development-only.

## Installed capabilities

The [host policy](https://github.com/anomalyco/opencode/blob/52e68df38925cdf256a8ede4ee7786d0d72c983d/packages/desktop/crates/opencode-plugin-runtime/src/capabilities.rs)
requires explicit privileges for installed plugins. `process` allows local programs for
filesystem operations and Git. `network` is required by the host for `Http.FetchAsync`
(`check_service_capability` maps it to `Capability::Network`) and is used only by the manual
update check. `server-write` permits session creation and moves, project renames and Git
initialization via the server. `Workspace.PickDirectoryAsync` only selects a folder. A successful
`--plugin-dir` check does not exercise installed permissions.

## Upgrading

- From native Rune: keep the same channel and use the installer update flag. The plugin id
  `scratch-chat`, `settings` and `bookkeeping` store names and scratch root are unchanged.
- From Electron: keep 1.2.2 while running Electron. On native Desktop use the installer instead
  of the npm GUI entry. Set a custom root again if needed. The installers do not move folders,
  migrate preferences or import sessions. Session visibility depends on the connected server.
- Dev, beta and stable have separate profiles. A common filesystem root does not imply shared
  plugin settings. Check the selected profile before updating.

## Verification

- Linux: the official dev AppImage (dev-610, host contract 1.19) loads the staged plugin in
  headless mode, including all four commands and the sidebar section. Older hosts may warn
  about the newer minor version. This is a loader check, not full support for 1.19.
- Linux: verified live for the in-app update flow (2.0.0 -> 2.1.0 and 2.1.1): download,
  hash and package verification, install with its backup, restart and trust approval. That
  flow is not yet tested live on Windows, where the row links to the release page.
- Before release: on a 1.20 native install on Windows and Linux, approve the three capabilities,
  create a scratch session, check the group, convert it with a file and conversation history,
  create a project, run **Check for updates** from the settings page (online and offline, download
  and install on Linux), verify the backup and the OpenCode restart/trust prompt, and verify settings
  after updating. See [installation](INSTALL.md).
