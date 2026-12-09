# The "AG" avatar beside "Scratch Chats"

The circular avatar showing **AG** next to the project title in the header is drawn by the host
from the project entry's own name/icon. It is not a component of this plugin.

## Where it comes from

The GUI SDK hands a session its project with the user's local name and icon:

- `MountedSession.project` (`node_modules/@opencode/plugin/dist/gui/host-apis.d.ts:705-712`):
  *"`name` and `icon` carry the user's local overrides"*.
- `MountedSession.listedProject` (`host-apis.d.ts:717-723`): the sidebar project *"with the
  user's local name and icon"*.
- `Project` = `ProjectListOutput[number]` (`node_modules/@opencode/client/dist/promise/generated/types.d.ts:1305-1310`)
  carries `name?: string` and `icon?: ProjectIcon`, where `ProjectIcon` is
  `{ url?, override?, color? }` (`types.d.ts:439`).

So "AG" is the host's rendering of that entry: the initials of a name, or a text
`icon.override`, or an icon `url`. The plugin never draws it.

## What the plugin controls

- The root project's **name only**: `src/flows/group.ts` matches the row by
  `samePath(project.canonical, root)` (`group.ts:36-45`) and calls
  `projectUpdate(project.id, { name: GROUP_NAME })` once (`group.ts:113`), where
  `GROUP_NAME = "Scratch Chats"` (`group.ts:11`).
- Its port cannot send anything else: `projectUpdate(projectId, input: { name: string })`
  (`src/shared/types.ts:61`), forwarded to `project.update({ projectID, name })`
  (`src/host/bridge.ts:205`).
- Its only header contributions are two `TitlebarItem` pills with plugin icons
  `"prompt"` and `"grid-plus"` (`src/ui/titlebar.tsx:63-79`). `src/ui/` has no avatar
  component.

## What it does not control

The host's local name/icon for the project entry. The plugin cannot read or write those local
overrides, and it never touches `Project.icon`. `samePath` compares whole segments (case-insensitive
on Windows, `src/shared/paths.ts:119`); no `project.id` or `project.name` is copied between rows
(`findRootProject` only tests `canonical` and returns the row itself).

## Two hypotheses

- **(a) Persisted local metadata.** An icon override (e.g. the text "AG") or a local name left from
  when the project was called something else ("acordes gaditanos" reads as AG). The plugin's rename
  changes the server name and leaves the local override alone.
- **(b) Same row, different project.** The configured root equals, segment for segment, the
  canonical of another project. `samePath` then matches that row, the plugin renames it, and its
  old icon stays because the rename never sends one.

**How to tell them apart.** Open the project entry in the app and look at its name/icon: a local
override that differs from the server name points to (a). Compare the configured root with the
`canonical` of every row in `project.list`: a single row whose canonical is the root but whose
history is another project points to (b).

## Recommendation

Ask the user to change the icon/name of the project in the app; that is the owner of this field.
If it is ever decided that the plugin should own it, `ProjectUpdateInput` does accept
`icon: { override }` (`types.d.ts:5814`) and `group.ts` could send it with the rename. Do not do
that without a decision: it would overwrite a choice the user made.
