# Known limitations

What the V2 API and the port cannot do, in the order they are likely to matter. Each item says what
happens, why, and what is left. Sources are the SDK 2.4.6 and the target app 2.4.5; anything not
observed in a running app is marked *unverified*.

## 1. The API is experimental and has no version field

**What happens.** `./gui-experimental` is the export's real name. There is no `apiVersion`, no
signature, no sandbox, no permission prompt and no compatibility window: a minor update can remove
an icon name or restrict a host function, and the plugin then fails to load. 2.4.0 already removed
two icons and restricted `System.open`.

**Why.** The GUI API shipped as experimental from 2.2.0 and says so in its docs.

**What is left.** Pin the app version, keep `@opencode/plugin` at 2.4.6, write `setup` defensively,
and check **Settings > Extensions > Plugins** after every update: a `setup` that throws only shows
up there.

## 2. Four slots, none of them a sidebar

**What happens.** The public `at` values are `window.bottom`, `session.header`,
`session.location.menu` and `session.panel.end`. Rune's two `sidebar.section` rows — *New scratch
chat* and *New project*, under the native rows — **cannot be placed where they were**. There is
no slot above the session list, and no way to add a section to the sidebar.

**Why.** The sidebar's own slots are private to the built-in plugins.

**What is left.** The commands (palette and keybind) plus the composer pill for *Convert*, and
optionally a `Panel` with its own tab or a `TitlebarItem`. None of these is the sidebar; the port
does not promise one. See [ARCH.md](ARCH.md) §5.

## 3. The session's "..." menu takes no plugin items

**What happens.** Rune hung convert and adopt off the conversation row and the header menu.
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

## 10. Cross-platform coverage

**What works.** The plugin declares `os: ["windows", "macos", "linux"]` (the SDK spells macOS
`macos`), so the host loads it on every desktop OS, and the bundle is the same on all three. The
Ipc uses portable `node:fs` calls and a plain `git` spawn, and the default root follows the platform:
`%LOCALAPPDATA%\Scratch Chat` on Windows, `~/Library/Application Support/Scratch Chat` on macOS and
`$XDG_DATA_HOME/Scratch Chat` (or `~/.local/share/Scratch Chat` when the variable is unset) on Linux. The
root is configurable in Settings.

**Rules that stay platform-specific.** `validateDirectory` models Windows drive letters and UNC
shares; on macOS and Linux it accepts POSIX absolute paths instead. Reserved device names
(`CON`, `PRN`, `AUX`, `NUL`, `COM1`-`COM9`, `LPT1`-`LPT9`) are a Windows rule and are still rejected
on every OS, so a folder created elsewhere stays usable on Windows. Path comparison folds case on
Windows and macOS, whose default filesystems are case-insensitive, and compares exactly on Linux.

**What is left.** Manual validation in the app has only been done on Windows; the macOS and Linux
runs are pending, including the app's install paths there. CI builds and tests on
`windows-latest`, `ubuntu-latest` and `macos-latest` with Node 24, which is not the same as running
the app.

## 11. Not a sandbox

**What happens.** One root means one git worktree: file tools and the shell can reach every
conversation folder underneath it, and an `AGENTS.md` or `opencode.json` at the root reaches every
conversation, because the server walks upward.

**Why.** The root is the project boundary; a nested `.git` per conversation would split the group,
which is the opposite of the point.

**What is left.** Use the host's permission settings when real isolation is needed. The plugin never
writes anything at the root except `.git` and conversation folders.

## 12. Deleting a conversation is not part of this port

**What happens.** Rune also deletes a chat with its folder (including the `delete.locked` best-effort
path). The V2 port does not: the command, its confirmation dialog, the `delete.*` error codes and the
pending-delete bookkeeping were removed by decision. The move half of the old item is kept as the root case of *Convert*.

**Why.** Scope: Delete was not needed to prove the API (see PORT-V2 §6), and the decision is to leave
the destructive flow out rather than carry it half-verified.

**What is left.** Deleting a chat is the host's own job and its folder stays on disk. The Ipc already
has `removeTree` (used by the conversion rollback), so it could be ported later, but no phase plans
it.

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

**What is left.** Keep module scope free of work (the entry only imports and defines) and pin the
version in the config. For a local run,
`docs/VALIDATION.md` §3 uses `OPENCODE_CONFIG_DIR` to point the app at a throwaway config root —
verified with `opencode debug paths config` (`packages/util/src/global.ts:79`) — while the plugin's own
root must still be aimed at a throwaway folder from the settings page. The packaged app, an offline
install and the auto-update of a version range are all *unverified*.
## 15. The toast port is a subset

**What happens.** `ToastPort.show` takes `title`, `description` and a variant of `info`, `success` or
`error`, and returns nothing. `info` is mapped to the host's `default` variant. The host can also show
a `loading` toast and hands back a handle to update or dismiss it; the port exposes neither.

**Why.** Every flow here reports one outcome in one call. A persistent "working" toast would need a
handle threaded through the dialog and the flow, for a copy that usually finishes at once.

**What is left.** A long conversion shows nothing until it ends. If that ever matters, widen the port
and the bridge together — the mapping is in `src/host/bridge.ts`.

## 16. A `SessionView` is derived, not served

**What happens.** `SessionsPort` builds each view from the client's synced state: `title` comes from
`data.session.get(id)?.title` and `busy` from `data.session.status(id) === "running"`. Both are the
window's live projection, not a server answer with the session. For `list()`, `directory` comes from
the session ref's `location`, and can be `""` when the server's list does not carry that session's
location yet.

**Why.** The GUI has no `Sessions.Get(id)`; the SDK exposes the sessions mounted in tabs and the
client's data store, nothing more.

**What is left.** A title that has not synced reads empty, and `busy` follows the client's status
rather than a fresh read. Convert re-checks through `session.get` (where busy is `time.busy`) before
moving, so the decision that writes to disk never depends on the projection.

## 17. `joinPath` does not validate

**What happens.** `joinPath` trims one side's separators and joins with the platform separator. It
does not reject `..`, absolute leaves, empty segments or illegal characters. Two edges follow: an
empty leaf returns the base without its trailing separator (`joinPath("C:\\", "")` is `"C:"`), and a
caller that forgets to validate can build a path outside its root.

**Why.** It is the pure string helper the flows share; validation is a separate, explicit step
(`validateName`, `validateDirectory`, `isInsideRoot`) so the reason for a refusal stays a `Result`
code.

**What is left.** Every caller validates first: names through `validateName`, directories through
`validateDirectory`, and `workspaces`/`convert` re-check with `isInsideRoot` before touching disk.
Code that adds a call site owns that check.

## 18. Extended-length (`\\?\`) and device paths are not supported (Windows-only)

**What happens.** `validateDirectory` accepts drive and UNC paths. An extended-length path
(`\\?\C:\...`) or a device path (`\\.\...`) is not modelled: the leading `?`/`.` becomes an ordinary
segment, so comparisons against a root and the directory the server reports can disagree.

**Why.** Windows tooling normally reports paths without the prefix, and Rune never handled them.

**What is left.** Avoid the prefix in the settings page. A path that arrives with it may pass
validation and then fail to match an existing project. The form is Windows-only:
macOS and Linux paths have no `\\?\` or `\\.\` prefix.

## 19. Windows filename aliases are not modelled (Windows-only)

**What happens.** The checks cover what Rune covered: reserved device names (with or without an
extension), illegal characters, a trailing dot or space on the name. They do not fold the other
aliases Windows accepts — a dot or space in the middle of a name, an 8.3 short name, or Unicode
normalisation differences — so `My.Chat` and `My.Chat.` are the same folder to Windows but different
strings to `samePath`.

**Why.** Parity with Rune; modelling the filesystem's alias rules is a project of its own.

**What is left.** The free-name probe (`exists`) catches the collision that matters when creating a
folder; comparisons between two stored paths may still miss an alias. These aliases are Windows
forms; none of these Windows alias rules is applied on macOS or Linux (case folding is covered in
§10).

## 20. `workspaceName` caps at `-999`, and the flow stops at 50 attempts

**What happens.** `workspaceName` tries `-2` … `-999` and, if every candidate is taken, returns
`<base>-999` — a name that already exists. The scratch flow probes the disk per candidate and gives up
after 50 attempts with `name.exists`, so in practice it never reaches the cap; the pure function on
its own does not promise uniqueness.

**Why.** A bounded loop keeps the helper total and free of I/O; the disk is the only authority on a
free name, so the flow owns the retry.

**What is left.** None for normal use: 50 same-day chats with the same first prompt is the point where
the error appears, and the next message changes the slug.

## 21. The Ipc id depends on `ctx.id` agreeing in both halves

**What happens.** `scratchFs(ctx.id)` names the Ipc `<ctx.id>.fs`, because the desktop main process
accepts only `<pluginId>` or `<pluginId>.<name>` and `Ipc.define` does not namespace a relative id.
The id is no longer tied to the npm package name: the documented install loads the plugin directory
as `local`, and `ctx.id` is `local` there.

**Why.** The rule comes from the host, not from the plugin (`host.ts:750`). The SDK exposes
`ctx.id` on `BaseContext`, which both `SetupContext` and `MainContext` extend.

**What is left.** The window (`ctx.main(scratchFs(ctx.id))`) and the main entry
(`ctx.provide(scratchFs(ctx.id), …)`) must derive the same id. That is read from the SDK types, not
executed in the real app: if a host ever assigned different ids per process, the bridge would reject
again. The previous failure (a hard-coded npm name) is gone.

## 22. The app run is Windows-only so far

**What happens.** Manual validation in the app has been done on Windows only. macOS and Linux are
unverified: no flow, Ipc call or store has been exercised there, and the POSIX path rules have no
app run behind them yet.

**Why.** The target app and every manual run so far are Windows; CI builds and tests on the three
OS, which is not the same as launching the app.

**What is left.** Run [VALIDATION.md](VALIDATION.md) on macOS and Linux and record the result in
[ROADMAP §Verification](ROADMAP.md#verification). Until then, treat the Ipc, store and flow
assumptions here as unconfirmed on those platforms; [STATUS.md](../STATUS.md) keeps the list.