# Architecture

How the Scratch Chat port fits OpenCode Desktop V2, how the code is layered, and which decisions
are the port's own. Written against the V2 GUI SDK **2.4.6** and the target app **2.4.5**. Status
markers: **[in repo]** the code exists here; **[verified]** read in the SDK or app source, or executed
on this machine; **[unverified]** assumed and to be confirmed against a running app. Build and test
results live in [ROADMAP §Verification](ROADMAP.md#verification).

The work plan behind this port lives outside this repository, in
`C:\Users\someone\Desktop\opencode-rune-plugins\PORT-V2.md`. That file is the source for API
equivalences, gaps and phase criteria; this document records the resulting design.

## 1. What the plugin is

A GUI plugin that turns "start a scratch conversation" into one click:

1. One workspace root, `%LOCALAPPDATA%\Scratch Chat` on Windows,
   `~/Library/Application Support/Scratch Chat` on macOS or `$XDG_DATA_HOME/Scratch Chat`
   (`~/.local/share/Scratch Chat` when the variable is unset) on Linux by default, with **one**
   `.git`, so every conversation folder underneath resolves to the same server project.
2. Each conversation gets its own subfolder of that root, so the agent's working directory is
   private to that conversation.
3. Two more flows: *Convert to Project* (one entry for both origins: a scratch chat is copied
   into a folder of its own, the root conversation is moved out; then `git init` when needed and
   the session moves) and *New project* (a folder anywhere, `git init`, a chat inside).

Non-goals: a second sidebar, HTML injection into the host's own chrome, a fork of OpenCode, global
config changes, background polling, an own database, and any security boundary between chats.

## 2. Entry and bundle

The plugin is a package whose `./gui-experimental` export is **one prebuilt CommonJS file**
(`dist/gui-experimental.cjs`, built by `gui()` from `@opencode/plugin/gui/vite`). The app evaluates
that file's default export in **every window** and **once in the desktop main process**, and calls
the matching side. **[verified]** (`packages/plugin/src/gui/vite.ts`, `host.ts`; docs "One file, two
processes"). The main-process evaluation runs with full Node and Electron access.

```ts
// src/gui.tsx
export default Plugin.define({
  stores: { prefs: Store.global(SettingsSchema, initial) },
  i18n: { en, es },
  icons: { scratch: SCRATCH_SVG },
  os: ["windows", "macos", "linux"],
  setup(ctx) { /* settings, bridge, flows, commands, slots, dialogs, settings page */ },
  main,            // registers the ScratchFs Ipc
})
```

**[in repo]**. Consequences that shape the code:

- **Setup is synchronous by contract.** The host rejects a setup that returns a thenable, so the
  entry builds the settings port, the bridge, the three flows and the UI registrations in one
  synchronous pass. `ctx` is read inside each call, never captured: the bridge looks the server up
  per invocation, because the SDK hands out a fresh client after a restart or re-authentication.
- **No work in module scope.** The bundle is evaluated again for each new window; a throw there would
  fail the plugin before anything registers. Imports are the only work.
- **Two process worlds.** `node:fs` and `node:child_process` are inert placeholders in a window;
  `solid-js` and the window UI modules are placeholders in the main process.
- **The id is the host's.** `Plugin.define` declares no id; the host uses the server plugin's id as
  `ctx.id`. A GUI-only package has no server half, so the id comes from how it is installed: the
  plugin directory's name (`local` for the documented `./plugins/local`), or the package name when
  the host resolves a `package.json`.

### The Ipc id

The desktop main process accepts an Ipc id only when it equals the plugin's id or starts with
`<pluginId>.` (`packages/desktop/src/main/plugin/host.ts:750`), and `Ipc.define` keeps the id
verbatim: a relative id is not namespaced. `ctx.id` is on both `SetupContext` and `MainContext`
(`BaseContext`), so `src/shared/ipc.ts` derives the token from it: `scratchFs(ctx.id)` is
**`<ctx.id>.fs`**. **[verified in code, not executed]**

Consequence: the id follows the install's runtime plugin id instead of the npm package name, so
renaming the package or the plugin directory no longer breaks the bridge. The window and main halves
must derive it from the same `ctx.id`; see [LIMITATIONS.md](LIMITATIONS.md) §21.

## 3. Layers

```text
src/gui.tsx        Plugin.define: wiring only, no logic
src/ui/            Solid JSX: commands, slots, dialogs, settings, strip, catalogs, styles, icons, format
src/flows/         the three use cases, on the ports below
src/host/          adapters over ctx: settings store and bridge (fs, sessions, clients, picker, toast)
src/shared/        types, Result, pure paths, actions, Ipc contract
src/main/          node:fs and git behind Ipc
test/              node:test suites for the pure layers
docs/              architecture, limitations, parity, roadmap, port notes, validation script
```

| Layer | May import | May not import | Why it is separate |
| --- | --- | --- | --- |
| `shared/` | `effect` (Schema, for the Ipc contract) | any `ctx`, any host API, `solid-js` | Runs under plain `node --test`, with no window and no app. |
| `main/` | `node:*` | `@opencode/plugin/gui` window APIs, `solid-js` | Its modules are ordinary async functions, callable from tests and from the Ipc adapter. |
| `host/` | `ctx`, `shared/` ports | `node:*` (except types) | The only place that knows the SDK's shapes; keeps `ctx` out of the flows. |
| `flows/` | `shared/`, the host ports | `ctx` directly, `node:*` | Naming, root and conversion rules stay testable and reviewable. |
| `ui/` | `solid-js`, `ctx.ui`, the ports | `node:*` | Rendering and registration only: no filesystem access, no second copy of the rules. |

The boundary is the port interfaces in `src/shared/types.ts` **[in repo]**: `ScratchFsPort`,
`SettingsPort`, `DraftPort`, `SessionsPort`, `ClientPorts`/`SessionClientPort`, `PickPort`,
`ToastPort`. The bridge implements them over `ctx`; the flows and the UI only see the interfaces.
`Result<T>` (`src/shared/result.ts`) keeps Rune's shape — `{ ok: true, value }` or
`{ ok: false, code, detail }` — so the error codes and the catalogs carry over.

`src/ui/format.ts` holds display-only helpers (path shortening, surrogate-safe truncation). They are
pure, so they test under Node; nothing in them reads the clock or the disk.

## 4. Filesystem and Git in `main`, through Ipc

The window can neither touch the disk nor spawn a process: `node:fs` and `node:child_process` are
inert, the protocol's `fs` group has read/list/find/write/watch but **no copy, no remove, no
mkdir**, and the only tree-creating HTTP call (`POST /api/experimental/fs/write`) cannot copy a
directory. So the plugin defines its own Ipc contract and implements it in `main`:

```ts
export function scratchFs(pluginId: string) {
  return Ipc.define({
    id: `${pluginId}.fs`,
    methods: {
      localAppData: { output: Schema.String },
      exists: { input: Schema.Struct({ path: Schema.String }), output: Schema.Boolean },
      isDirectory: { … }, mkdirs: { … }, copyTree: { … }, removeTree: { … }, gitInit: { … },
    },
  })
}
```

**[in repo]** in `src/shared/ipc.ts`; the main entry registers it with
`ctx.provide(scratchFs(ctx.id), {...})` and the bridge calls `ctx.main(scratchFs(ctx.id))`. Per the
SDK, a window call waits for `main` and rejects when it cannot answer — on the web, while `main` is
off or failed, or when a method throws. **[verified]** (`context.ts`, `main`).

Realisation choices in `src/main/` **[in repo]**, tested in `test/main-fs.test.ts`:

- `localAppData()` is the platform data base of the default root: `LOCALAPPDATA` on Windows (with
  `<home>\AppData\Local` as the fallback), `~/Library/Application Support` on macOS, and
  `$XDG_DATA_HOME` or `~/.local/share` on Linux. Settings can override the root.
- `mkdirs` is `fs.mkdir(recursive: true)` plus a check that the result is a directory.
- `copyTree` is `fs.cp` with `recursive: true, force: false`: a missing destination is created, an
  existing one is reused only when it is an empty directory, and nothing already there is
  overwritten, so *Convert* can never write over files the user already has. No `robocopy`, no
  shell.
- `removeTree` accepts a missing path as success and refuses a filesystem root.
- `gitInit` spawns `git init` with a separate argv, `shell: false` and the directory as `cwd`, so a
  path with spaces arrives intact. Re-running it on a repository is success (`git init` exits 0).
  *Convert* initializes a repository only when the destination is not already inside a Git work
  tree (an ancestor `.git`, a file for linked worktrees), so no nested repository is made.
- Rollback in *Convert* (both variants): a reused folder is never removed. Before
  `session.move`, a failed `git init` removes only a folder the flow created, and a failed copy
  leaves what it wrote (it cannot tell its partial copy from a folder that appeared meanwhile).
  Once `session.move` was asked, nothing is removed: the session may already point at the folder
  even when the answer is lost. A retry with the same name is refused by `target.exists` with its
  own message.
- Every path must be absolute; a relative one throws (`requireAbsolute`), because the plugin never
  wants a path resolved against an unexpected cwd.

## 5. Window state

One store, `prefs`:

```ts
export const stores = { prefs: Store.global(SettingsSchema, initial) }
```

- The value is an Effect `Schema.Struct` (`root: string | null`, `showActions: boolean`,
  `location: string | null`), stored under `plugin.<id>.prefs`.
- Rune's `settings` shape is mirrored; from Rune's `bookkeeping` only the renamed-project record
  survives (the pending-delete list is not part of the port).
- **No `from` migration.** Rune's keys live under a different plugin id, and Rune never published a
  V2 build, so there is nothing reliable to import; the port starts from defaults. Revisit when the
  id is settled. See [LIMITATIONS.md](LIMITATIONS.md) §13.
- Reads are normalized (`normalizeSettings`): an old, partial or malformed value, or an empty string,
  becomes the default instead of leaking into a path. `update` applies a patch, normalizes, and skips
  a write when nothing changed.

## 6. Commands, slots and surfaces

**[in repo]** in `src/ui/`:

| Surface | What it is |
| --- | --- |
| Command `new` (`mod+alt+shift+n`) | New scratch chat in a folder of its own. |
| Command `project` (`mod+alt+shift+m`) | Opens the *Start New Project* dialog. |
| Command `convert` (`mod+shift+c`) | Opens *Convert to Project* for the routed session, at the root or inside it; blocked with a reason when it does not apply. |
| Command `settings` (no default bind) | `ctx.layout.settings("settings")`. |
| Composer pill | *Convert* for the routed session while it is at the root or inside it and idle. |
| Slot `session.location.menu` | *Copy path* for the conversation's directory. |
| Slot `window.bottom` | The strip under the window: the two session actions (*New scratch chat*, *New Project*) always; when the root check fails it adds the reason (code and path) and a button to the settings page. |
| `SettingsPage` id `settings` | Root folder, show-actions switch, default project folder, shortcuts. |
| Dialogs | The host's own dialog and fields, driven by `ui/dialog-model.ts` (pure form state and validation). |
| `icons.scratch` | One declarative SVG, registered before setup. |

Keybinds are the host's `Command.bind` strings, parsed by the app's `parseStroke`; `Mod` is Ctrl on
Windows and Linux and Cmd on macOS. So the defaults read `Ctrl+Alt+Shift+N`, `Ctrl+Alt+Shift+M` and
`Ctrl+Shift+C` on Windows/Linux, and `Cmd+Option+Shift+N`, `Cmd+Option+Shift+M` and `Cmd+Shift+C` on
macOS. The defaults are Rune's chords, restored by product decision
because the platform-neutral `mod+shift+n/m/e` collided with the host's own shortcuts; the cost is
that `Ctrl+Alt` is AltGr on Windows/Linux and `Option+Shift` can be a dead key on macOS, and the user
can change any of them in **Settings > Shortcuts**.
The catalogs are inline (`en`, `es`), because the SDK has no locale files.

## 7. Data layout and naming

The default root is `%LOCALAPPDATA%\Scratch Chat` on Windows,
`~/Library/Application Support/Scratch Chat` on macOS and `$XDG_DATA_HOME/Scratch Chat`
(`~/.local/share/Scratch Chat` when unset) on Linux; Settings can point it anywhere.

```text
<root>\                          <- settings.root, created on first use
  .git\                          <- one repository for the whole root, no commits, no remote
  2026-12-08-my-chat\            <- one conversation
```

- Folder name `<YYYY-MM-DD>-<slug>`, local date, slug of the first prompt, `-2`, `-3`… on
  collision. `workspaceName` and `slugify` are pure and tested; see §20 of the limitations for the
  cap.
- Nothing but `.git` and conversation folders is written at the root. An `AGENTS.md` or a config
  there would reach every conversation, because the server walks upward.
- `validateName` / `validateDirectory` reject reserved device names, `<>:"/\|?*%`, control
  characters, trailing dot or space, relative paths and wildcards before any disk call.

## 8. Decisions taken without the user

Choices the port made on its own, each reversible and each with its reason:

1. **Root `Scratch Chat` under the platform's data directory** (with the space), not
   `Scratch-Chat`: it keeps Rune's folder name, so the layout and the documentation stay the same;
   only the base differs (`%LOCALAPPDATA%` on Windows, `~/Library/Application Support` on macOS,
   `$XDG_DATA_HOME` or `~/.local/share` on Linux). Settings can override it. The project default
   stays `Scratch-Chat-Projects` because a proposed folder is easier to type without spaces.
2. **`git init` in `main` for the root**, not `vcs.init`: the endpoint initialises the *project*
   directory and answers 409 both for "already a repository" and for "inside another one", so it
   cannot guarantee one `.git` at the root.
3. **`os: ["windows", "macos", "linux"]`**: the SDK knows exactly those three ("macos", not
   "darwin"; "linux" covers any other desktop), the filesystem half uses portable `node:fs` and a
   plain `git` spawn, and the host treats a listed OS as desktop-only. The Windows path checks
   stay, and POSIX absolute paths are accepted elsewhere.
4. **No store migration**: Rune's keys are under another id and no V2 build of Rune exists.
5. **`ToastPort` as a subset**: `info` maps to the host's `default` variant; the port does not expose
   the `loading` variant or the handle (`dismiss`/update). The flows are short and report one
   outcome, so a handle would be unused.
6. **The root is created on first use, explicit or default**: `ensureRoot` runs the recursive
   `mkdirs` for a configured `settings.root` that is missing too, so a path that appears later
   starts working without clearing the setting. The default root is persisted only after its folder
   exists: a failed creation never leaves a stored root later runs would trust. A failure keeps its
   code and path (`path.notWritable` + root, `git.failed` + root) for the bottom strip, and the
   check is shared while in flight so concurrent callers do not race `git init`. An explicit root is
   never rewritten: when it cannot be created, the toast names the path and says to check
   permissions or change the root in Settings (`error.path.notWritable.withPath`), and
   `settings.root` keeps the user's value.

## 9. Verified against assumed

| Claim | Evidence | State |
| --- | --- | --- |
| The bundle is one CJS file, evaluated per window and once in `main` | `packages/plugin/src/gui/vite.ts`, `host.ts` | [verified] |
| This entry builds: `npm run build` → one CJS file, 24 modules, 47,056 bytes | `npm run build` (see ROADMAP §Verification) | [verified by execution] |
| `ctx.main(token)` waits for `main` and rejects on the web or when `main` throws | `packages/plugin/src/gui/context.ts` | [verified] |
| An Ipc id must be `<pluginId>` or start with `<pluginId>.` | `packages/desktop/src/main/plugin/host.ts:750` | [verified in code] |
| Four public slots, no sidebar slot | `registries.ts`, `builtin.ts` | [verified] |
| `fs`/`child_process` are inert in a window; no tree-copy endpoint exists | SDK docs, `packages/protocol/src/groups/fs.ts` | [verified] |
| `OPENCODE_CONFIG_DIR` redirects the config root | `packages/util/src/global.ts:79`; `opencode debug paths config` | [verified by execution] |
| `Store.global` accepts this schema and persists under `plugin.<id>.prefs` | `desktop/src/main/plugin/storage.ts`; `host-apis.ts` | [unverified] until the plugin runs |
| `vcs.init` returns 409 inside another repository and leaves the tree intact | `packages/core/src/vcs.ts` | [verified by reading], [unverified by running] |
| `session.move` accepts `{ directory }` and returns 204 | `packages/protocol/src/groups/session.ts` | [verified by reading] |
| The flows work end to end in the packaged app | — | [unverified]; see `docs/VALIDATION.md` |

## 10. Sources

- Port plan and API equivalences: `opencode-rune-plugins/PORT-V2.md` (outside this repo).
- SDK: `opencode-server/packages/plugin/src/gui/{plugin,declarations,context,host-apis,registries,builtin,vite,core}.ts`.
- GUI docs: `opencode-server/services/site/src/docs/content/build/plugins/gui/index.mdx`.
- Rune, for the rules this port keeps: `opencode-rune-plugins/scratch-chat/docs/ARCH.md`.