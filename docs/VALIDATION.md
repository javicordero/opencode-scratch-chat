# Validation

The manual script for proving this port in the real app: OpenCode Desktop V2 **2.4.5**. On Windows
it is installed at `%LOCALAPPDATA%\Programs\@opencode-aidesktop\OpenCode.exe`; the macOS and Linux
install paths are **[pending]**. The app run is Windows-only so far. Nothing here changes the
user's configuration without permission, and nothing here deletes user data.

Status markers, as in `ARCH.md`:

- **[verified]** read in the SDK or the app source, or executed on this machine; the file and line are given.
- **[pending]** the plan (`PORT-V2.md` §11) marks it unverified, or the code it needs does not exist yet.
  A run of this script is what turns it into a fact.

The work plan lives outside this repository, in
`C:\Users\someone\Desktop\opencode-rune-plugins\PORT-V2.md` (§5 packaging and installation, §11 pending
checks). The API facts quoted below were read from the V2 source tree at
`C:\Users\someone\Desktop\opencode-rune-plugins\opencode-server`.

## 0. What can be validated today

| Surface | Today | Why |
|---|---|---|
| `npm install`, `npm test` | Runs | The tree builds and tests under Node. |
| `npm run typecheck` | Re-run before trusting | `ARCH.md` reports a failure in `src/host/bridge.ts` from the mid-port state. |
| `npm run build` → `dist/gui-experimental.cjs` | **[pending]** | The `Plugin.define` entry and the window modules now exist (`src/gui.tsx`, `src/ui/*`); §2 is what confirms the bundle. |
| Loading the bundle in the app, F1, F2, F4, §4.7 | **[pending]** | Needs a green build and a load (§3). |
| F3 (Convert) | **[pending]** | Needs F2's dialog and the `copyTree` / `gitInit` Ipc. |
| App run on macOS/Linux | **[pending]** | Only the Windows run was done; the app's install paths there are not documented yet. |

Run the sections in order once the build produces `dist/gui-experimental.cjs`. Sections 2 and 3 can be
exercised earlier to prove the loading path with any throwaway bundle.

## 1. Prerequisites

| Requirement | Check | Expected on this machine |
|---|---|---|
| Node ≥ 20 | `node -v` | v24.22.3 |
| npm | `npm -v` | 11.19.1 |
| git on `PATH` | `git --version` | 2.47.0.windows.2 |
| Desktop V2, not V1 (Windows) | `Test-Path "$env:LOCALAPPDATA\Programs\@opencode-aidesktop\OpenCode.exe"` | True |
| App version | About/Help of the installed build | 2.4.5 (target; the SDK is pinned at 2.4.6) |
| CLI, only for diagnostics | `opencode --version` | 2.2.6 |
| Real global config, read only | `%USERPROFILE%\.config\opencode\opencode.json` on Windows, `~/.config/opencode/opencode.json` elsewhere | Exists, not modified |

The app and the CLI each run their own background server. The app reads its plugins from
`opencode.json(c)`; the TUI's `cli.json` is irrelevant here.

## 2. Build

From the repository root:

```powershell
npm install
npm test          # node --test "test/**/*.test.ts"
npm run typecheck # tsc --noEmit
npm run build     # vite build
```

`npx vite build --watch` rebuilds the bundle on every change, for the local install loop. CI runs
`npm ci`, `npm run check` and `npm run build` on `windows-latest`, `ubuntu-latest` and
`macos-latest` with Node 24 (`.github/workflows/ci.yml`).

| Step | Success looks like | Failure means |
|---|---|---|
| `npm install` | `node_modules` filled; `@opencode/plugin@2.4.6` resolved | Registry or proxy problem; no plugin code involved |
| `npm test` | 111 tests, 0 failures | Pure-logic regression: flows, paths, i18n or main-side fs |
| `npm run typecheck` | No output, exit 0 | Expected red today: `src/host/bridge.ts` |
| `npm run build` | `dist/gui-experimental.cjs` exists, one file | Still "Could not resolve entry" until `src/gui.tsx` lands |

The bundle must be **one** CommonJS file. `gui()` inlines every dynamic `import()` and fails the build on
modules the app does not provide (`effect/*`, `solid-js/*`, `@opencode/*` outside the shared list). A build
that emits a second chunk is a bug, not a configuration to work around.

Sanity check without the app:

```powershell
Get-Item dist\gui-experimental.cjs | Select-Object Name,Length
```

```sh
ls -l dist/gui-experimental.cjs
```

## 3. Install locally without touching the real config

Two options. A is the default; B needs the user's permission.

### Option A — a temporary config root (`OPENCODE_CONFIG_DIR`)

Supported, and verified by execution:

- `packages/util/src/global.ts:79` — `acquire({ config: process.env.OPENCODE_CONFIG_DIR ?? Path.config })`.
- `opencode debug paths` printed `config C:\Users\someone\AppData\Local\Temp\opencode-cfgtest` with the
  variable set, and `C:\Users\someone\.config\opencode` without it.
- Without the variable, Windows takes the XDG default `%USERPROFILE%\.config\opencode`, not `%APPDATA%`
  (`packages/util/src/global-roots.ts:5-18`; `global-roots.ts` has no Windows branch).

Steps:

1. **Quit the app and stop its background server.** The service outlives the app and is adopted again on
   the next launch (`packages/desktop/src/main/service/background-service.ts`, `probe`/`ensure`), so it
   keeps the environment it was spawned with.

   ```powershell
   opencode service stop
   Get-Process OpenCode -ErrorAction SilentlyContinue
   ```

   ```sh
   opencode service stop
   pgrep -fil opencode || true
   ```

2. **Create a throwaway config root** and its plugin folder:

   ```powershell
   $cfg = Join-Path $env:TEMP "scratch-chat-validate"
   New-Item -ItemType Directory -Force "$cfg\plugins\local"
   ```

   ```sh
   cfg="$(mktemp -d "${TMPDIR:-/tmp}/scratch-chat-validate.XXXXXX")"
   mkdir -p "$cfg/plugins/local"
   ```

3. **Copy the bundle** into `$cfg\plugins\local` as `gui-experimental.cjs`:

   ```powershell
   Copy-Item dist\gui-experimental.cjs "$cfg\plugins\local\gui-experimental.cjs" -Force
   ```

   ```sh
   cp dist/gui-experimental.cjs "$cfg/plugins/local/gui-experimental.cjs"
   ```

4. **Write** `$cfg\opencode.json` with the plugin list (the shape in `examples/opencode.json`):

   ```json
   {
     "$schema": "https://opencode.ai/config.json",
     "plugins": ["./plugins/local"]
   }
   ```

   `./plugins/local` is resolved from the config document's own directory, not from the CWD
   (`packages/core/src/config/plugin/source.ts:143-147`). A local directory with no `package.json` is
   loaded as `gui-experimental.cjs` (or `.js`) at its root (docs, "Reload and updates"). A directory
   whose `package.json` has a `name` and an `exports` map resolves through that map instead; this
   package exports `./gui-experimental`.

5. **Launch the app from a shell that has the variable**, so the child processes inherit it:

   ```powershell
   $env:OPENCODE_CONFIG_DIR = $cfg
   & "$env:LOCALAPPDATA\Programs\@opencode-aidesktop\OpenCode.exe"
   ```

   On macOS and Linux the app's launch path is [pending]; export the variable in the launching
   shell first:

   ```sh
   export OPENCODE_CONFIG_DIR="$cfg"
   # then launch the installed app; its path on macOS/Linux is [pending]
   ```

6. **Confirm the redirection** from another shell during the run:

   ```powershell
   $env:OPENCODE_CONFIG_DIR = $cfg; opencode debug paths config
   ```

   ```sh
   OPENCODE_CONFIG_DIR="$cfg" opencode debug paths config
   ```

What this option does **not** isolate, and why the next point matters:

- `data`, `cache`, `state`, `log` and the session database stay in the user's real home
  (`opencode debug paths` above).
- The app's own user data does not move: on Windows, `%APPDATA%\ai.opencode.desktop` holds `drafts.sqlite` (the
  plugin's stores live under `plugin.<id>.*`, `packages/desktop/src/main/plugin/storage.ts:19-31`), plus
  `logs\<timestamp>\`. On macOS and Linux the app data directory is [pending].
- **Point the plugin's root at a throwaway folder first** (Settings page, §4.4), so no real conversation
  folder is created near the real default root (`%LOCALAPPDATA%\Scratch Chat` on Windows,
  `~/Library/Application Support/Scratch Chat` on macOS, `$XDG_DATA_HOME/Scratch Chat` on Linux).

**[pending]** Whether the *packaged* app forwards the inherited environment to the sidecar unchanged. The
main process does not scrub it (`packages/desktop/src/main/lifecycle/environment.ts` only adds `OPENCODE_*`
flags and, on macOS/Linux, the shell environment), and `packages/desktop/perf/startup.bench.ts:67` sets
`OPENCODE_CONFIG_DIR` for benchmarks, which is evidence but not a run in the 2.4.5 build. If the plugin does
not appear, fall back to B.

### Option B — the real global config, with permission

Ask first, in writing, in the session. Then:

1. Back up:
   `Copy-Item "$env:USERPROFILE\.config\opencode\opencode.json" "$env:USERPROFILE\.config\opencode\opencode.json.bak"`.
   On macOS/Linux: `cp ~/.config/opencode/opencode.json ~/.config/opencode/opencode.json.bak`.
2. Copy the bundle to `%USERPROFILE%\.config\opencode\plugins\local\gui-experimental.cjs`. On macOS/Linux:
   `mkdir -p ~/.config/opencode/plugins/local && cp dist/gui-experimental.cjs ~/.config/opencode/plugins/local/gui-experimental.cjs`.
3. Add `"plugins": ["./plugins/local"]` beside the existing keys; keep every other key as it was.
4. Restart the app (and `opencode service restart` if the plugin does not appear).
5. Remove the entry and the folder at the end (§7), and restore the backup.

`opencode plugin add` is not the tool here: it takes an npm or git target and rejects local paths
(`packages/cli/src/commands/handlers/plugin/add.ts:17-34`).

## 4. Flows

Common preconditions: one server connected, the plugin listed as loaded in Settings › Extensions › Plugins,
and a throwaway root set in the plugin's settings page.

Folder names are `YYYY-MM-DD-<slug>` with `-2`, `-3`… for repeats (`src/shared/paths.ts`, `workspaceName`).

### 4.1 F1 — New scratch chat

Command palette: **New scratch chat** (group "Scratch Chats").

| Step | Expected |
|---|---|
| Create three in a row | Three folders under the root: `2026-12-09-scratch-chat`, `…-2`, `…-3` |
| Look at each folder | Unique names, none overwritten, each empty of files |
| Look at the root | Exactly one `.git`, at the root, none inside the three folders |
| Look at the window | Each create opens a draft in its own folder; the folder shows as a project |
| Repeat with a root that does not exist yet | The root is created on first use, still with one `.git` |

Checks for "one `.git`":

```powershell
git -C "$env:LOCALAPPDATA\Scratch Chat" rev-parse --show-toplevel   # the root itself
Get-ChildItem "$env:LOCALAPPDATA\Scratch Chat" -Recurse -Force -Directory -Filter .git | Measure-Object
```

```sh
root="$HOME/Library/Application Support/Scratch Chat"     # macOS
root="${XDG_DATA_HOME:-$HOME/.local/share}/Scratch Chat"   # Linux
git -C "$root" rev-parse --show-toplevel   # the root itself
find "$root" -type d -name .git | wc -l
```

The plugin runs the real `git init` in the main process (`src/main/git.ts`, `spawn`, no shell), so the 409
ambiguity of `vcs.init` does not apply: an empty result means the Ipc path failed silently.

**[pending]** A draft has no session in the GUI (`ShellTab.sessionID` is `undefined`), so "the draft is really
in that folder" can only be confirmed by sending one prompt and reading the session's
`location.directory`. Do that for at least one of the three, and record the result.

### 4.2 F2 — New project

Command palette: **Start New Project**; the dialog has Name, Location, **Choose…**.

| Step | Expected |
|---|---|
| Open the dialog and cancel the system picker | Dialog stays open, no folder and no project appear |
| Type `CON`, then `a:b`, then a name ending in a dot | Inline error (reserved word, illegal characters, trailing dot); **Create** stays disabled; nothing on disk |
| Use an existing folder path | Error "That folder already exists"; nothing written |
| Create `demo` under a new path | Folder exists, `.git` **inside it**, project listed in the host sidebar, draft opens with an empty prompt |
| Create inside another repository | It succeeds; the new folder may inherit the parent repository. Accept it and do not retry |
| Create twice with the same name | Second attempt rejected, first folder untouched |

```powershell
git -C "C:\Users\someone\Desktop\demo" rev-parse --show-toplevel
```

```sh
git -C "$HOME/Desktop/demo" rev-parse --show-toplevel
```

### 4.3 F3 — Convert to Project

Meaningful for a scratch chat (a session under the root) and for the root conversation itself. Palette: **Convert to Project**.

| Step | Expected |
|---|---|
| Convert with the session mid-turn | Refused: "The conversation is working. Try again when it finishes." Nothing copied |
| Convert to an existing **empty** folder | Reused: the session moves there and nothing in it is overwritten |
| Convert to an existing non-empty folder | Refused with "That folder already exists…"; nothing removed |
| Convert to a folder inside a Git work tree | No nested repository is created; the outer project keeps the folder |
| Convert a finished session | Toast "Converted to a project: <name>" for a chat folder, or "Moved into its own folder" for the root conversation; the session stays open, `location.directory` is the destination, the project is registered, the tree is identical |
| After the conversion | **The source folder still exists.** A 204 from the move is never rolled back |
| Compare trees | Same files and sizes; no `.git` carried over; the destination has its own `.git` |

Where `location.directory` is visible: reopen the session's location row, or ask the session for its
metadata. **[pending]** The move is applied at the next step boundary when the session is active
(`packages/core/src/session/move.ts:127-168`), and the exact behaviour of each `delivery` value is
unverified. Test with the session idle first, then active, and note both.

### 4.4 Settings page

Settings → search **Scratch Chats**, or the **Scratch Chat Settings** command.

| Step | Expected |
|---|---|
| Open | Page shows Root folder (the platform default or "Not set yet"), Initialize Git in new projects, the shortcut readout |
| Change the root to a throwaway folder, create a session, restart the app | The session lands under the new root; the setting survives the restart |
| Fresh install, read the Git switch | On by default: new project folders get a repository until it is switched off |
| Toggle "Initialize Git in new projects" off | New project folders get no repository; Convert still ensures one at its destination |
| Clear the root | It reads as unset; the default root comes back on next use |

The value lives in `plugin.<id>.prefs` in `drafts.sqlite`, so "persists across restarts" also proves the
store survived, not only the UI.

### 4.5 i18n

| Step | Expected |
|---|---|
| Switch the app language to Spanish with the settings page open | Labels, dialogs, toasts and errors change **without reloading** the window |
| Trigger an error in Spanish (illegal project name) | Spanish message, not an English fallback and not the raw key |
| Switch back to English | Same, and a key missing from `es` falls back to English, never to the key text |

### 4.6 Commands and shortcuts

| Step | Expected |
|---|---|
| Palette, type "scratch" | Group "Scratch Chats" with New scratch chat, Start New Project, Convert to Project, Scratch Chat Settings |
| Settings › Shortcuts, bind "New scratch chat" | The bound key opens a scratch chat from anywhere in the window |
| No server connected | New scratch chat fails with "No server is connected…", and nothing is created on disk |

### 4.7 Parity with Rune

`docs/PARITY.md` states the rule each check protects. Every row also names what the code registers today, so
a failure reads as a parity bug with a file to open, not as a surprise.

#### Titlebar pills

| Step | Expected |
|---|---|
| Look at the titlebar | Two pills: **New scratch chat** (icon `prompt`) and **New project** (icon `grid-plus`) |
| Hover each pill | Tooltip shows the **effective** chord: `Ctrl+Alt+Shift+N` and `Ctrl+Alt+Shift+M` |
| Click each pill | Same action as its palette command: a scratch chat opens, or the project dialog opens |

Facts: `src/ui/titlebar.tsx` registers both pills, and each tooltip is `ctx.keybinds.keybind("<plugin>.<command>")`
joined with `+` (`titlebar.shortcut` is the bare `{{keys}}`), which is why a rebind shows up without reloading.
The chords come from `src/ui/keybinds.ts`: `newChat` = `mod+alt+shift+n`, `newProject` =
`mod+alt+shift+m`, `convert` = `mod+shift+c`; settings has no default bind. A pill whose
command has no keys shows no tooltip rather than an empty pair.

#### Default shortcuts and rebinding

| Step | Expected |
|---|---|
| `Ctrl+Alt+Shift+N` with a scratch chat focused | A new scratch chat opens in its own folder |
| `Ctrl+Shift+C` on a scratch chat or on the root conversation | The Convert dialog opens |
| `Ctrl+Alt+Shift+M` | The New project dialog opens |
| Settings › Shortcuts, rebind New scratch chat to `Ctrl+Shift+Y` | The new chord creates a scratch chat, `Ctrl+Alt+Shift+N` no longer does, and the pill tooltip shows `Ctrl+Shift+Y` at once |
| Restart the app | The custom chord survives, and the tooltip and shortcut chip still show it |
| Unbind the shortcut | No chord triggers it; the pill tooltip shows no keys, and the settings page reads "No shortcut bound" |

Rebinds belong to the host, not to the plugin: they are not in `opencode.json`. `Command.bind` is only the
default and `ctx.keybinds.keybind()` returns the effective value, reactively (`packages/plugin/src/gui/host-apis.ts:1242-1248`).
`mod` is Ctrl on Windows/Linux and Cmd on macOS, so Convert's `mod+shift+c` is `Ctrl+Shift+C` on
Windows/Linux and `Cmd+Shift+C` on macOS (`src/ui/keybinds.ts`). On Windows/Linux `Ctrl+Alt` is
AltGr on many European layouts: if `Ctrl+Alt+Shift+N/M` types a character instead of firing, that is
the documented AltGr trade-off, and rebinding in Settings › Shortcuts is the way out.

#### Composer pill

| Session | Expected |
|---|---|
| A scratch chat inside the root, not the root itself | Pill "Convert" |
| A conversation whose folder **is** the root | Pill "Convert" (the same dialog, moving the conversation out) |
| A conversation outside the root | No pill |
| A conversation that is working (busy) | No pill |
| Switch tabs quickly | The pill follows the routed session and never shows on the wrong one |

Facts: `src/ui/composer-pill.tsx` gates `show` on the routed session from the bridge, its `busy` mark and
`isInsideRoot`/`samePath` against the stored root, and reads the same state again in `run`.

#### Slots

| Where | Expected |
|---|---|
| The conversation's location menu | **Copy path** only; Convert is no longer a row there |
| A conversation's header | No plugin button; Convert lives in the composer pill and the palette |
| Copy path | Writes the folder to the clipboard and toasts the path |

`src/ui/slots.tsx` registers the single `session.location.menu` row. The header button and the menu's convert
row were removed when the pill took over, so seeing either is a regression.

#### Dialogs

| Step | Expected |
|---|---|
| Open New project | Title "Start New Project", fields Name and Location (with **Choose…**), buttons **Cancel** / **Create project**. No subtitle line |
| Open Convert | Title "Convert to Project", fields Name and Location, buttons **Cancel** / **Convert**. No subtitle line |
| Existing folder in New project | "That folder already exists. Choose another name." under the field (`error.name.exists`) |
| Existing non-empty folder in Convert | "That folder already exists. Convert will not overwrite it; choose another name." (`error.target.exists`, `src/flows/destination.ts`) |
| Existing empty folder in Convert | No error: the folder is reused |
| Switch language with a dialog open | Its title, fields, buttons and error line change too |

Read the copy in both languages against `src/ui/i18n.ts`: the English and Spanish strings are the source of truth,
so a paraphrase in the UI is a bug in the UI.

#### Settings page

| Step | Expected |
|---|---|
| Open it | Four rows: **Root folder**, **Initialize Git in new projects**, **New scratch chat shortcut**, **Convert to Project shortcut** |
| Page icon | The comment icon in the settings list and on the page (`icon: "comment"`, `src/ui/settings.tsx`) |
| Both shortcuts bound | `Ctrl+Alt+Shift+N` and `Ctrl+Shift+C` as chips, read through `ctx.keybinds.keybind()`, so they follow a change made in Settings › Shortcuts while this page stays open |
| Unbind one in Settings › Shortcuts | That row reads "No shortcut bound" (`settings.shortcut.unbound`) and shows no chip, without a reload |
| Change the root | Saved at once and kept after a restart |

#### Hot i18n

| Step | Expected |
|---|---|
| Settings › language to Spanish, settings page open | Page title, rows and buttons switch to Spanish with no reload |
| Open a dialog in Spanish | Title, fields and buttons in Spanish; an error shows the Spanish message, not the English one |
| Composer pill in Spanish | "Convertir" (un solo texto para ambos orígenes) |
| Back to English | Everything returns; no Spanish text is left behind |

#### Folders and the single repository

| Where | Expected |
|---|---|
| Scratch root | Windows `%LOCALAPPDATA%\Scratch Chat`, macOS `~/Library/Application Support/Scratch Chat`, Linux `$XDG_DATA_HOME/Scratch Chat` (or `~/.local/share/Scratch Chat`) — with the space |
| Default project parent | `Scratch-Chat-Projects` under the same base: `%LOCALAPPDATA%` on Windows, `~/Library/Application Support` on macOS, `$XDG_DATA_HOME` or `~/.local/share` on Linux — hyphenated |
| `.git` | Exactly one, at the root; the conversation folders inside have none |

```powershell
Get-ChildItem "$env:LOCALAPPDATA" -Directory -Filter "Scratch*" | Select-Object Name
Get-ChildItem "$env:LOCALAPPDATA\Scratch Chat" -Recurse -Force -Directory -Filter .git | Measure-Object
```

```sh
# macOS
ls -d "$HOME/Library/Application Support"/Scratch*
find "$HOME/Library/Application Support/Scratch Chat" -type d -name .git | wc -l
# Linux
ls -d "${XDG_DATA_HOME:-$HOME/.local/share}"/Scratch*
find "${XDG_DATA_HOME:-$HOME/.local/share}/Scratch Chat" -type d -name .git | wc -l
```

The two names are the defaults of `src/flows/workspaces.ts` and `src/flows/projects.ts`, under the
platform's data directory; the settings page repeats them only as placeholders (`src/ui/settings.tsx`).

## 5. Plugin errors

**Settings › Extensions › Plugins** is the only place a failed plugin explains itself. A `setup` that throws
leaves the plugin *failed* and its message there (`packages/plugin/src/gui/host.ts:376-392`).

| What you see | Means |
|---|---|
| Plugin listed, GUI off | The switch was turned off, or the server part failed: a plugin whose server part fails has no GUI |
| *failed* with a message | `setup` threw; read the message, then the app log (§6) |
| Not listed at all | Wrong config root (`OPENCODE_CONFIG_DIR` not inherited), path not resolved (`./plugins/local` is relative to the config file), or the id collides with an app plugin |
| Listed, no command | `setup` ran but the registration threw, or the id nests under a reserved one |

A bundle built for the wrong process shows up the same way: window code at module scope touching Node, or
`main` code touching Solid, gets an inert placeholder and fails inside `setup`.

## 6. When it fails, look here

| Place | What it tells you |
|---|---|
| `%APPDATA%\ai.opencode.desktop\logs\<timestamp>\` | App and main-process log, including plugin load errors and the sidecar's output |
| `%APPDATA%\ai.opencode.desktop\drafts.sqlite` | The plugin's stores: table `state`, keys `plugin.<id>.*` |
| The default root: `%LOCALAPPDATA%\Scratch Chat` on Windows, `~/Library/Application Support/Scratch Chat` on macOS, `$XDG_DATA_HOME/Scratch Chat` (or `~/.local/share/Scratch Chat`) on Linux | Which folders exist, whether `.git` sits where it should |
| `opencode debug paths` | Whether the config redirection is actually in effect |
| `opencode service status` / `stop` | A stale service holding the old environment |
| `git -C <dir> rev-parse --show-toplevel` | Which repository a folder really belongs to |
| Settings › Extensions › Plugins | Load state and the `setup` error |

Copy `drafts.sqlite` before opening it in a SQLite tool; the app keeps it locked while running.
The app's own data paths above are the Windows ones; on macOS and Linux they are [pending].

## 7. Cleanup

1. Remove the plugin entry from whichever config was used: delete the temporary root
   (`Remove-Item -Recurse -Force $cfg`) or restore the backup
   (`Move-Item -Force "$env:USERPROFILE\.config\opencode\opencode.json.bak" "$env:USERPROFILE\.config\opencode\opencode.json"`).
   On macOS/Linux: `rm -rf "$cfg"`, and restore with
   `mv -f ~/.config/opencode/opencode.json.bak ~/.config/opencode/opencode.json`.
2. Unset the variable in that shell or close it: `Remove-Item Env:\OPENCODE_CONFIG_DIR` on
   Windows, `unset OPENCODE_CONFIG_DIR` on macOS/Linux. Never set it at user level: it would follow
   every launch.
3. Restart the app and `opencode service restart`, then confirm the plugin is gone from Settings ›
   Extensions › Plugins.
4. **Do not delete user data**: neither the default root (`%LOCALAPPDATA%\Scratch Chat` on
   Windows, `~/Library/Application Support/Scratch Chat` on macOS, `$XDG_DATA_HOME/Scratch Chat`
   or `~/.local/share/Scratch Chat` on Linux), nor the app's own data directory
   (`%APPDATA%\ai.opencode.desktop` on Windows; macOS/Linux [pending]) with `drafts.sqlite`, logs
   and tabs. Delete only the throwaway root this script created, and only if the user agrees.
   Leftover `plugin.<id>.*` rows in `state` are harmless.
5. Keep `dist/` and `node_modules/`; they are the build, not the install.

## 8. Pending, in one list

Every item below is marked **[pending]** above and in `PORT-V2.md` §11. Record the outcome beside it when a
run settles it:

- The packaged app forwards `OPENCODE_CONFIG_DIR` to its sidecar, and the plugin loads from it.
- A draft created by `layout.draft` really lives in the folder asked for, and how the sidebar shows a folder
  that is not a listed project.
- `git init` through the Ipc works in an installed plugin, including folders with spaces and non-ASCII names.
- Convert with the session idle and active: which `delivery` value applies and when the move lands.
- `Store.global` accepts the settings schema, and the values survive an app restart and an update.
- Startup cost of the bundle being evaluated once per window.
- Config and cache locations on each OS, and what `OPENCODE_CONFIG_DIR`
  changes beyond the config directory (nothing).
- The app run on macOS and Linux: install path, plugin load, the flows, store persistence and the
  per-OS default root.
- The comment icon, both shortcut rows and their "No shortcut bound" fallback are drawn as described (§4.7).