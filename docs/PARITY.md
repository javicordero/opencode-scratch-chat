# Parity: Rune ↔ V2

What the V2 port reproduces from Rune, what it had to adapt, and what neither host allows.
The inventory is a snapshot: Rune as read on **2026-12-09**, with its batch still open (uncommitted
changes), and the V2 GUI SDK **2.4.6** / target app **2.4.5**. The V2 port declares
`os: ["windows", "macos", "linux"]`. Re-verify every row at close; this file only records what was checked then.

Status values: **IDENTICAL** (same behaviour, different host API), **PORTED** (was missing, now built in
this batch), **ADAPTED** (same intent, other placement or mechanism), **ADDED** (V2 only),
**IMPOSSIBLE** (no equivalent), **NOT PORTED** (possible but out of this batch).

## Snapshot

- Rune: `scratch-chat`, own contract **1.15**, working tree dirty (batch in progress).
- V2: GUI SDK **2.4.6**, installed app **2.4.5**, experimental API without `apiVersion`.
- Port: this repository, `os: ["windows", "macos", "linux"]`, one bundle for window and main.

## Parity table

| Area | Rune | V2 | Status | Reason |
| --- | --- | --- | --- | --- |
| Copy and texts | Same en/es strings for commands, dialogs and settings; dialogs have no subtitles; no "draft/borrador" in the UI | Same catalogues, same copy | IDENTICAL | Only the message keys were renamed (`errors.<code>` → `error.<code>`); the strings themselves did not change |
| Icons | `prompt` (new session), `grid-plus` (new project), `folder-add-left` (convert/adopt), `comment` (settings), `folder` (picker) | Same five names, same drawings | IDENTICAL | V2 does not ship `chat`/`message`, and neither side needs them; the plugin's own mark is declared separately |
| Shortcuts | *New session* = `mod+alt+shift+n`, *New project* = `mod+alt+shift+m`, *Convert* = `mod+shift+c`, *Adopt* = `mod+shift+e`; no bind for settings | The same three chords for the shared commands: *New scratch chat* = `mod+alt+shift+n`, *Start New Project* = `mod+alt+shift+m`, *Convert* = `mod+shift+c` (covers both origins); no bind for settings. *Adopt* has no separate chord (its move is Convert's root case) | ADAPTED | `Mod` is Ctrl on Windows/Linux and Cmd on macOS. The chords are Rune's, restored by product decision after the platform-neutral `mod+shift+n/m/e` defaults collided with OpenCode's own shortcuts. `Ctrl+Alt` is AltGr on Windows/Linux and `Option+Shift` can be a dead key on macOS: the risk is accepted and documented, and binds are plain strings on `Command`, rebindable in **Settings › Shortcuts** and persisted in `settings.v3` (not `opencode.json`); `ctx.keybinds.keybind("<pluginId>.<commandId>")` returns the effective chord |
| Shortcuts in settings | Editable in the plugin's settings page | The row is informative only; editing happens in the host's **Settings › Shortcuts** | ADAPTED | The host owns `Command` binds and persists them in `settings.v3`; a plugin page cannot rebind them |
| Global access | No plugin-registrable ≡ menu; in Rune the ≡ menu belongs to the host and the plugin rows live in the sidebar | No ≡ menu for plugins either; two `TitlebarItem`s instead (global pill with the name, shortcut in the tooltip) plus palette commands | ADAPTED | The host's ≡ menu is fixed; V2 has no sidebar, so the entry points move to the titlebar and the palette |
| Convert next to the composer | No pill | One `ComposerPill` ("Convert"), shown for a scratch session inside the root and for the root conversation itself | ADDED | Requested by the user; Rune's convert was only reachable from the palette and the header |
| Convert dialog | *From* / *Name* / *Location*, existing-folder message (`target.exists`, own copy), verify after the move | Same fields and copy; one dialog for both origins; an existing **empty** folder is reused, a non-empty one is `target.exists`; a repository is created unless the destination is already in a Git work tree | ADAPTED | The copy and move variants had drifted (move reused any folder and never made a repository); they now share one destination policy, documented in `src/flows/destination.ts` |
| Live dialog validation | Validates on every change (debounced) and keeps *Confirm* disabled until the disk check passes | Pure validation on change, disk check on submit; *Confirm* is not held back by a pending disk check | ADAPTED | Same rules, different rhythm: no debounce and no pre-submit round trip in a window; a folder that appeared in between surfaces as a toast from the flow. Priority medium |
| Adopt | Its own palette command and conversation row | No separate entry: the move into a project is the root case of *Convert* (same command, same dialog, same pill), still gated like Rune's row | ADAPTED | One visible action instead of two near-identical ones; the move implementation (rollback, verification) is kept behind the unified entry |
| Delete conversation | Palette plus a destructive confirmation on the conversation row; a folder locked by a running session waits in `pendingDeletes` | Does not exist: no command, no dialog, no `delete.*` error codes and no pending-delete bookkeeping | NOT PORTED | Dropped by decision; Rune's row is kept for the record |
| Default folders | Root `%LOCALAPPDATA%\Scratch Chat`, projects `%LOCALAPPDATA%\Scratch-Chat-Projects`; one `.git` at the root (a real `git init` on `main`) | Same names under the platform's data directory: `%LOCALAPPDATA%` on Windows, `~/Library/Application Support` on macOS, `$XDG_DATA_HOME` (or `~/.local/share`) on Linux; the root is configurable in Settings; one `.git` at the root (a real `git init` on `main`) | IDENTICAL | The folder names and the single-repository rule are the plugin's own; only the base follows the OS (Rune hard-coded `%LOCALAPPDATA%`) and the filesystem calls moved to the main-process bridge |
| Root on first launch | Creates the scratch root and its `.git` on first launch | Creates them on first use and warns in the bottom strip | ADAPTED | No startup hook in the V2 plugin API; a missing root or `main` is reported where the user looks. Priority low |
| Root project name | Renames the root project to "Scratch Chats" once, then leaves a later user name alone | `project.list` + `project.update` through the typed client, once per project recorded in `bookkeeping.renamed`; fires when the first session appears (`createKeyed`) and persists on the server across restarts | PORTED | V2 exposes both endpoints; the one-shot record reproduces Rune's rule and never fights a later rename |
| Sidebar | Two rows under the native session list (*New scratch chat*, *New project*) | No sidebar slot; the four public slots are `window.bottom`, `session.header`, `session.location.menu`, `session.panel.end` | IMPOSSIBLE | Sidebar sections are reserved for the built-in plugins; the substitute is a `TitlebarItem` |
| Theme and motion | No CSS of its own; only host tokens, instant hover | `ctx.add(Style, css)` injects a string verbatim; the plugin animates its own surfaces (dialogs, bottom strip, settings) on entry: `opacity` + `translateY(2px)`, 150 ms, `cubic-bezier(0.2, 0, 0, 1)`, switched off by `prefers-reduced-motion: reduce` and `:root[data-motion="reduce"]` | ADAPTED | 150 ms and the easing copy the host's tab transitions (`packages/app/src/shell/titlebar/tab-groups.css:177,193-195`); no global duration/easing tokens exist and the host's JS spring (`panel-motion.ts`) cannot be reused. Titlebar and composer pills are host-rendered nodes outside the plugin's styling boundary, so the plugin does not animate them; the composer pill panel is already animated by the host (150 ms ease-out, `composer-lane.css:69-86`) |
| Duplicated actions | Convert in the palette and the header; adopt the same; delete only in the palette | One Convert in the palette and the pill; copy path added to `session.location.menu`; no button in `session.header` | ADAPTED | One action, two reachable paths; the header button was dropped once the pill covered the common case |
| Conversation "..." menu | Not registrable | Not registrable | IMPOSSIBLE | `MenuItem` accepts only `session.panel`, `server.add` and `server.row`; the header menu is a host component with a fixed list |
| New-session toast | Confirms the new chat with a toast | Same toast | IDENTICAL | Added in this batch to match Rune; the draft itself is still fire-and-forget |
| Home | Draws nothing | Registers nothing | IDENTICAL | Neither API offers a home contribution |
| Experimental API | Own contract **1.15** | Experimental, no `apiVersion`; SDK 2.4.6 against app 2.4.5 | ADAPTED | Every call is defensive and pinned; a minor app update can still break load or `setup` |

## Technical differences (impossible or adapted)

**No sidebar, no "..." menu.** Rune's two rows and its conversation-menu items have no V2 slot.
The port keeps the same actions through a `TitlebarItem` pill (name plus effective shortcut in the
tooltip), palette commands and the composer pill. The sidebar is not simulated; a `Panel` or
`window.bottom` would be a different product, not a relocation.

**Global entry point.** The ≡ menu is host-owned in both hosts. Rune could sit next to the native
sidebar rows; V2 cannot, so the titlebar carries the plugin's identity and the palette carries the
commands.

**Motion.** Rune inherits the host's transitions and adds none. V2 lets the plugin inject CSS with
`ctx.add(Style, css)`, but not the host's motion tokens or its spring. The port therefore gives its
own surfaces a short entry — opacity and a 2 px rise, 150 ms, `cubic-bezier(0.2, 0, 0, 1)` — that
copies the host's tab timing and is switched off by `prefers-reduced-motion` and
`:root[data-motion="reduce"]`. Titlebar and composer pills are host-rendered nodes a plugin cannot
style, so they are not animated from here; the composer pill's panel already has the host's
150 ms ease-out.

**Filesystem and process.** Rune ran `fs` and `git` from its own process. A V2 window has neither,
so the port routes create, copy and `git init` through its main-process Ipc; while `main` is off
(web build) those flows are unavailable, as in [LIMITATIONS](LIMITATIONS.md) §4.

## V2 additions

- **Composer pill** for *Convert to Project*, on a scratch session and on the root conversation.
  Rune had no near-input entry point.
- **`TitlebarItem` pill** with the plugin name, its icon and the shortcut in the tooltip: the
  replacement for the missing sidebar rows.
- **Copy path** in `session.location.menu`, so the folder can be reached from the location
  menu even when conversion is not applicable.

## Not ported yet

- **Sidebar parity**: not achievable; the titlebar substitute is final for this host.
