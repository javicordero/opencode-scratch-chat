# Known limitations

What the V2 API and the port cannot do, in the order they are likely to matter. Each item says what
happens, why, and what is left. Sources are the SDK 2.4.6 and the target app 2.4.5; anything not
observed in a running app is marked *unverified*.

## 1. The API is experimental and has no version field

**What happens.** `./gui-experimental` is the export's real name. There is no `apiVersion`, no
signature, no permission prompt and no compatibility window: a minor update can remove an icon name
or restrict a host function, and the plugin then fails to load. 2.4.0 already removed two icons and
restricted `System.open`.

**Why.** The GUI API shipped as experimental from 2.2.0 and says so in its docs.

**What is left.** Pin the app version, keep `@opencode/plugin` at 2.4.6, write `setup` defensively,
and check **Settings > Extensions > Plugins** after every update: a `setup` that throws only shows
up there.

## 2. Four slots, none of them a sidebar

**What happens.** The public `at` values are `window.bottom`, `session.header`,
`session.location.menu` and `session.panel.end`. Rune's two `sidebar.section` rows — *New scratch
session* and *New project*, under the native rows — **cannot be placed where they were**. There is
no slot above the session list, and no way to add a section to the sidebar.

**Why.** The sidebar's own slots are private to the built-in plugins.

**What is left.** The commands (palette and keybind) plus `session.header` for *Convert*, and
optionally a `Panel` with its own tab or a `TitlebarItem`. None of these is the sidebar; the port
does not promise one. See [ARCH.md](ARCH.md) §5.

## 3. The session's "..." menu takes no plugin items

**What happens.** Rune hung convert, adopt and delete off the conversation row and the header menu.
In V2, `ctx.add(MenuItem, { menu })` accepts only `session.panel`, `server.add` and `server.row`; the
header's built-in "..." menu is not extensible.

**Why.** The menu is a host component with a fixed item list.

**What is left.** `session.header` (a button at the end of the header), the panel's "+" menu, or the
palette. A conversion from a closed tab needs a row in `session.location.menu`.

## 4. No filesystem and no child process in a window

**What happens.** In a window, `node:fs` and `node:child_process` are inert placeholders. Creating a
folder, copying a tree, deleting it and running `git init` happen only in the main process, through
the plugin's own Ipc (`ScratchFs`). A window call rejects when `main` is off or failed.

**Why.** The app evaluates the bundle in two processes and gives each only what it can use.

**What is left.** While the main entry is unavailable — for example the web build, which has no
main process at all — **every flow that creates or copies a folder is unavailable**, and so is
*Convert*. There is no fallback: the HTTP `fs` group cannot copy or remove trees.

## 5. No raw HTTP from a window

**What happens.** `Server.RequestAsync` does not exist here. A window has `ctx.client` and
`ctx.servers.get(id).client`, the typed clients of the sidecar, plus RPC to its own main process.
An endpoint the client does not generate cannot be called from a window.

**Why.** The GUI talks to the server through the generated client only.

**What is left.** Stay on generated methods (`location.get`, `vcs.init`, `session.get`,
`session.move`) and route anything else through `main`.

## 6. A draft is fire-and-forget

**What happens.** `ctx.layout.draft({ server, directory, prompt })` returns `void` and creates no
session, so the plugin cannot tell whether the chat opened, and there is no event to wait for. A
draft has no `session` either, so `ctx.sessions.current()` is `undefined` until the user sends
something.

**Why.** The draft is the host's own concept; the API only asks for it.

**What is left.** Create the folder first and accept that a failure surfaces later, at the first
prompt. The success criterion is the folder existing as a project plus a draft that opens.

## 7. `layout.draft` does not validate the directory

**What happens.** A draft pointing at a directory that does not exist is accepted; the failure
arrives later, when the session is created. The server, in turn, accepts a nonexistent directory
and leaves a phantom project row.

**Why.** Neither side stats the path on the draft call.

**What is left.** The flow creates the directory and registers the project
(`client.location.get`) *before* opening the draft, and treats that as the check.

## 8. `vcs.init` cannot promise a repository of its own

**What happens.** `vcs.init` initialises at the project's directory, not at an arbitrary path, and
answers **409** both for "there is already a repository here" and for "this folder sits inside
another repository". The two cases cannot be told apart from the response.

**Why.** The endpoint maps both conditions to one status.

**What is left.** The root gets its repository from `git init` in `main`, which is unambiguous.
Project and conversion targets accept `vcs.init` and treat a 409 as "already has Git"; a folder
inside another repository keeps that parent repository, which is documented rather than fixed. All
of this is read from the server source, not executed yet.

## 9. Session moves are deferred, and not transactional

**What happens.** `session.move` answers 204, but with the session active the server moves it at the
next delivery boundary; the `delivery` value decides what happens to the turn in progress. Once 204
is returned the destination must never be deleted, because the session may already point at it.

**Why.** The server owns the move; the plugin only asks.

**What is left.** Check `busy` first (`session.get`), verify afterwards with `session.get` that
`location.directory` is the target, roll back a copied tree **only before** the move, and never
delete anything after it. The exact effect of each `delivery` value is *unverified*.

## 10. Windows first

**What happens.** Path rules, reserved device names, drive and UNC handling and the tests are
written for Windows. Nothing on macOS or Linux has been run, and `%LOCALAPPDATA%` is the root's
base.

**Why.** The target app and every verification so far are Windows.

**What is left.** Treat other platforms as unsupported. If that stays true, declare
`os: ["windows"]` so the host does not load the plugin where it cannot work.

## 11. Not a sandbox

**What happens.** One root means one git worktree: file tools and the shell can reach every
conversation folder underneath it, and an `AGENTS.md` or `opencode.json` at the root reaches every
conversation, because the server walks upward.

**Why.** The root is the project boundary; a nested `.git` per conversation would split the group,
which is the opposite of the point.

**What is left.** Use the host's permission settings when real isolation is needed. The plugin never
writes anything at the root except `.git` and conversation folders.

## 12. Adopt and Delete are not part of this port

**What happens.** Rune also adopts a session born at the root and deletes a chat with its folder
(including the `delete.locked` best-effort path). The V2 port's phases cover the three flows,
settings and i18n; adopt and delete are not in them.

**Why.** Scope: they were not needed to prove the API (see PORT-V2 §6). Their absence is a decision,
not a capability gap; the pure predicates for Adopt are already in `src/shared/actions.ts`.

**What is left.** A later phase can port them over the same Ipc (`removeTree` and `session.move`
already exist). Until then, deleting a chat is the host's own job and its folder stays on disk.

## 13. Window state only in the declared store

**What happens.** `stores` are window state, keyed `plugin.<id>.<key>` and stored in the app's
`drafts.sqlite`; main-process values have to go through `ctx.storage.store`. Values must be Effect
`Schema`s. Rune's own stored settings are not read (no `from` migration is wired), so a user of both
plugins starts with defaults.

**Why.** The two plugins store under different keys and there is no migration step.

**No migration, on purpose.** `from` could import Rune's `plugin.scratch-chat.settings`, but the V2 id
is not fixed and Rune never published a V2 build, so there is nothing reliable to read. The store is
`prefs` (`Store.global` with an Effect `Schema` for `root`, `showActions` and `location`), keyed
`plugin.<id>.prefs`, in `src/host/state.ts`; whether the host loads and keeps it is *unverified* until
the plugin runs.

## 14. Start-up and packaging

**What happens.** The whole bundle is evaluated in every window and once in the main process. The
plugin cannot be installed from a local path with `opencode plugin add` (it rejects local paths);
the local loop is a directory in `plugins` in the global config, or a fresh `npm`/Git install.

**Why.** The app loads prebuilt bundles; installing a plugin is a config entry.

**What is left.** Keep module scope free of work and pin the version in the config. For a local run,
`docs/VALIDATION.md` §3 uses `OPENCODE_CONFIG_DIR` to point the app at a throwaway config root —
verified with `opencode debug paths config` (`packages/util/src/global.ts:79`) — while the plugin's own
root must still be aimed at a throwaway folder from the settings page. The packaged app, an offline
install and the auto-update of a version range are all *unverified*.