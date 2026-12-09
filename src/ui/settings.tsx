import type { SettingsPage, SetupContext } from "@opencode/plugin/gui"
import { Show, createEffect, createResource, createSignal } from "solid-js"
import { joinPath, validateDirectory } from "../shared/paths.ts"
import type { SettingsPort, ScratchFsPort } from "../shared/types.ts"
import { CLASSES } from "./styles.ts"

// The plugin's Settings page, as Rune draws it: where scratch chats live, the Git choice for new projects and the
// two shortcuts the host publishes. Every field persists through `SettingsPort.update` only; nothing here touches the filesystem
// beyond reading the LOCALAPPDATA the default root is built on, and no folder is created from this page (Rune behaves
// the same: the root is made on first use).

// The folder name Rune derives from LOCALAPPDATA. It lives in ./flows/workspaces.ts; it is repeated here because this
// page only needs the text it shows as a default, not the flow itself.
const ROOT_NAME = "Scratch Chat"

/** What the page needs from the host: the settings store, and the base folder the default hangs from. */
export interface SettingsPageDeps {
  readonly settings: SettingsPort
  readonly fs: ScratchFsPort
}

/**
 * The Scratch Chats settings page. Register it with `ctx.add(SettingsPage, item)`: the host lists it after its own
 * pages and opens it at `/settings?tab=settings`.
 */
export function settingsPage<D>(ctx: SetupContext<D>, deps: SettingsPageDeps): SettingsPage {
  const t = (key: string, params?: Record<string, string | number | boolean>): string => ctx.t(key, params)

  // A failed validation answers a bare code ("path.notAbsolute"); the catalog keeps every code under `error.`.
  function errorText(code: string): string {
    const key = "error." + code
    const text = ctx.t(key)
    return text === key ? ctx.t("error.unknown") : text
  }

  function Settings() {
    // The stored value is the source of truth; the field keeps a draft so a half-typed path is never persisted.
    const [rootText, setRootText] = createSignal(deps.settings.settings().root ?? "")
    const [rootError, setRootError] = createSignal("")

    // The default needs the app data folder once; a browser window has none, which reads as an empty string.
    const [appData] = createResource(async () => {
      try {
        return await deps.fs.localAppData()
      } catch {
        return ""
      }
    })

    // Follow the store when someone else changes the value (another window, a flow that resolved the root). A draft
    // being typed is left alone: only a change of the stored value re-syncs the field.
    let syncedRoot: string | null = deps.settings.settings().root
    createEffect(() => {
      const stored = deps.settings.settings().root
      if (stored === syncedRoot) return
      syncedRoot = stored
      setRootText(stored ?? "")
      setRootError("")
    })

    function defaultRoot(): string {
      const base = appData()
      return typeof base === "string" && base !== "" ? joinPath(base, ROOT_NAME) : ""
    }

    // The folder the page acts on: the stored root, else the one the plugin would use while none is stored. Show only
    // appears for it, and only in the desktop app, where a file manager can be asked to reveal a folder.
    const shownRoot = (): string => deps.settings.settings().root ?? defaultRoot()

    // An empty field is "unset", which the store keeps as null; anything else must pass the shared path check
    // before it is written, so a relative or wildcard path never reaches the store.
    function storeRoot(value: string): void {
      const path = value.trim()
      if (path === "") {
        setRootError("")
        deps.settings.update({ root: null })
        return
      }
      const valid = validateDirectory(path)
      if (!valid.ok) {
        setRootError(valid.code)
        return
      }
      setRootError("")
      deps.settings.update({ root: path })
    }

    // The native picker is desktop only: without `ctx.desktop` the button is not rendered at all.
    async function pickRoot(): Promise<void> {
      const desktop = ctx.desktop
      if (!desktop) return
      let picked: readonly string[] = []
      try {
        picked = await desktop.pick({ directory: true, title: t("settings.root") })
      } catch {
        setRootError("unknown")
        return
      }
      const path = picked[0]
      if (path === undefined || path === "") return
      // A pick is a finished choice: apply it at once, without a second confirmation.
      setRootText(path)
      storeRoot(path)
    }

    // A failed reveal has no place to be reported: the folder manager is the only feedback it has.
    async function revealRoot(): Promise<void> {
      const desktop = ctx.desktop
      const path = shownRoot()
      if (!desktop || path === "") return
      try {
        await desktop.reveal(path)
      } catch {
        // Nothing to show: the reveal either opened the folder or did not.
      }
    }

    // The effective keybind of a published command, empty when the user unbound it. Read through `ctx.keybinds` so the
    // chips follow a change made in Settings > Shortcuts while this page stays open. The host owns them: the rows show
    // the binding, they never edit it.
    const shortcut = (command: "new" | "convert"): readonly string[] => ctx.keybinds.keybind(`${ctx.id}.${command}`)

    return (
      <ctx.ui.SettingsLayout title={t("settings.title")} description={t("settings.description")}>
        <div class={CLASSES.animIn}>
          <ctx.ui.SettingsSection>
            <ctx.ui.SettingsRow id="settings-root" title={t("settings.root")}>
              <div class={CLASSES.field}>
                <div class={CLASSES.row + " " + CLASSES.rowWrap}>
                  <ctx.ui.TextInput
                    class={CLASSES.input}
                    label={t("settings.root")}
                    value={rootText()}
                    placeholder={defaultRoot()}
                    invalid={rootError() !== ""}
                    onInput={(value) => {
                      setRootText(value)
                      if (rootError() !== "") setRootError("")
                    }}
                    onSubmit={() => storeRoot(rootText())}
                  />
                  <div class={CLASSES.actions + " " + CLASSES.actionsWrap}>
                    <Show when={ctx.desktop}>
                      <ctx.ui.Button icon="folder" size="small" onClick={() => void pickRoot()}>
                        {t("common.browse")}
                      </ctx.ui.Button>
                    </Show>
                    <Show when={ctx.desktop !== undefined && shownRoot() !== ""}>
                      <ctx.ui.Button size="small" onClick={() => void revealRoot()}>
                        {t("settings.reveal")}
                      </ctx.ui.Button>
                    </Show>
                  </div>
                </div>
                <Show when={rootError() !== ""}>
                  <span class={CLASSES.error}>{errorText(rootError())}</span>
                </Show>
              </div>
            </ctx.ui.SettingsRow>

            <ctx.ui.SettingsRow id="settings-init-git" title={t("settings.initGit")}>
              <ctx.ui.Switch
                label={t("settings.initGit")}
                hideLabel
                checked={deps.settings.settings().initGit}
                onChange={(checked) => deps.settings.update({ initGit: checked })}
              />
            </ctx.ui.SettingsRow>

            <ctx.ui.SettingsRow id="settings-shortcut" title={t("settings.shortcut")}>
              <Show
                when={shortcut("new").length > 0}
                fallback={<span class={CLASSES.muted}>{t("settings.shortcut.unbound")}</span>}
              >
                <ctx.ui.Keybind keys={shortcut("new")} />
              </Show>
            </ctx.ui.SettingsRow>

            <ctx.ui.SettingsRow id="settings-convert-shortcut" title={t("settings.convertShortcut")}>
              <Show
                when={shortcut("convert").length > 0}
                fallback={<span class={CLASSES.muted}>{t("settings.shortcut.unbound")}</span>}
              >
                <ctx.ui.Keybind keys={shortcut("convert")} />
              </Show>
            </ctx.ui.SettingsRow>
          </ctx.ui.SettingsSection>
        </div>
      </ctx.ui.SettingsLayout>
    )
  }

  return {
    id: "settings",
    icon: "comment",
    get title(): string {
      return t("settings.title")
    },
    // Indexed without mounting the page: the ids match the rows' `id`, so a search pick reveals its row.
    get entries() {
      return [
        { id: "settings", title: t("settings.title"), description: t("settings.description") },
        {
          id: "settings-root",
          title: t("settings.root"),
          keywords: "folder root path reveal change",
        },
        { id: "settings-init-git", title: t("settings.initGit"), keywords: "git repository init vcs" },
        { id: "settings-shortcut", title: t("settings.shortcut"), keywords: "keybind keyboard shortcut hotkey" },
        {
          id: "settings-convert-shortcut",
          title: t("settings.convertShortcut"),
          keywords: "keybind keyboard shortcut hotkey convert project",
        },
      ]
    },
    render: () => <Settings />,
  }
}
