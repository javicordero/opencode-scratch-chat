import type { SettingsPage, SetupContext } from "@opencode/plugin/gui"
import { Show, createEffect, createResource, createSignal } from "solid-js"
import { joinPath, validateDirectory } from "../shared/paths.ts"
import type { SettingsPort, ScratchFsPort } from "../shared/types.ts"
import { CLASSES } from "./styles.ts"

// The plugin's Settings page: where scratch chats live, the palette actions and the default project folder.
// Every field persists through `SettingsPort.update` only; nothing here touches the filesystem beyond reading
// the LOCALAPPDATA the two defaults are built on, and no folder is created from this page (Rune behaves the same:
// the root is made on first use).

// The two folder names Rune derives from LOCALAPPDATA. They live in ./flows/workspaces.ts and ./flows/projects.ts;
// they are repeated here because this page only needs the text they show as a default, not the flows themselves.
const ROOT_NAME = "Scratch Chat"
const PROJECTS_PARENT = "Scratch-Chat-Projects"

/** What the page needs from the host: the settings store, and the base folder the defaults hang from. */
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
    // The stored values are the source of truth; the fields keep a draft so a half-typed path is never persisted.
    const [rootText, setRootText] = createSignal(deps.settings.settings().root ?? "")
    const [rootError, setRootError] = createSignal("")
    const [locationText, setLocationText] = createSignal(deps.settings.settings().location ?? "")
    const [locationError, setLocationError] = createSignal("")

    // Both defaults need the app data folder once; a browser window has none, which reads as an empty string.
    const [appData] = createResource(async () => {
      try {
        return await deps.fs.localAppData()
      } catch {
        return ""
      }
    })

    // Follow the store when someone else changes a value (another window, a flow that resolved the root). A draft
    // being typed is left alone: only a change of the stored value re-syncs the field.
    let syncedRoot: string | null = deps.settings.settings().root
    let syncedLocation: string | null = deps.settings.settings().location
    createEffect(() => {
      const stored = deps.settings.settings().root
      if (stored === syncedRoot) return
      syncedRoot = stored
      setRootText(stored ?? "")
      setRootError("")
    })
    createEffect(() => {
      const stored = deps.settings.settings().location
      if (stored === syncedLocation) return
      syncedLocation = stored
      setLocationText(stored ?? "")
      setLocationError("")
    })

    function defaultRoot(): string {
      const base = appData()
      return typeof base === "string" && base !== "" ? joinPath(base, ROOT_NAME) : ""
    }

    function defaultLocation(): string {
      const base = appData()
      return typeof base === "string" && base !== "" ? joinPath(base, PROJECTS_PARENT) : ""
    }

    // The line under the root row: the path the plugin would use while no root is stored.
    function rootHint(): string {
      if (deps.settings.settings().root !== null) return ""
      if (appData() === undefined) return ""
      const fallback = defaultRoot()
      return fallback === "" ? t("settings.root.unset") : t("settings.root.default", { path: fallback })
    }

    function locationHint(): string {
      if (deps.settings.settings().location !== null) return ""
      const fallback = defaultLocation()
      return fallback === "" ? "" : t("settings.root.default", { path: fallback })
    }

    // An empty field is "unset", which the store keeps as null; anything else must pass the shared path check
    // before it is written, so a relative or wildcard path never reaches the store.
    function storeRoot(text: string): void {
      const path = text.trim()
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

    function storeLocation(text: string): void {
      const path = text.trim()
      if (path === "") {
        setLocationError("")
        deps.settings.update({ location: null })
        return
      }
      const valid = validateDirectory(path)
      if (!valid.ok) {
        setLocationError(valid.code)
        return
      }
      setLocationError("")
      deps.settings.update({ location: path })
    }

    // The native picker is desktop only: without `ctx.desktop` the button is not rendered at all.
    async function pick(into: "root" | "location"): Promise<void> {
      const desktop = ctx.desktop
      if (!desktop) return
      let picked: readonly string[] = []
      try {
        picked = await desktop.pick({
          directory: true,
          title: into === "root" ? t("settings.root") : t("dialog.project.location"),
        })
      } catch {
        if (into === "root") setRootError("unknown")
        else setLocationError("unknown")
        return
      }
      const path = picked[0]
      if (path === undefined || path === "") return
      // A pick is a finished choice: apply it at once, as Rune's Change button did.
      if (into === "root") {
        setRootText(path)
        storeRoot(path)
        return
      }
      setLocationText(path)
      storeLocation(path)
    }

    return (
      <ctx.ui.SettingsLayout title={t("command.settings.title")} description={t("settings.description")}>
        <ctx.ui.SettingsSection>
          <ctx.ui.SettingsRow
            id="settings-root"
            title={t("settings.root")}
            description={
              <Show when={rootHint() !== ""}>
                <span class={CLASSES.muted}>{rootHint()}</span>
              </Show>
            }
          >
            <div class={CLASSES.field}>
              <div class={CLASSES.row}>
                <ctx.ui.TextInput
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
                <Show when={ctx.desktop}>
                  <ctx.ui.Button icon="folder" size="small" onClick={() => void pick("root")}>
                    {t("common.browse")}
                  </ctx.ui.Button>
                </Show>
                <ctx.ui.Button size="small" onClick={() => storeRoot(rootText())}>
                  {t("settings.change")}
                </ctx.ui.Button>
              </div>
              <Show when={rootError() !== ""}>
                <span class={CLASSES.error}>{errorText(rootError())}</span>
              </Show>
            </div>
          </ctx.ui.SettingsRow>

          <ctx.ui.SettingsRow
            id="settings-show-actions"
            title={t("settings.showActions")}
            description={t("settings.showActions.description")}
          >
            <ctx.ui.Switch
              label={t("settings.showActions")}
              hideLabel
              checked={deps.settings.settings().showActions}
              onChange={(checked) => deps.settings.update({ showActions: checked })}
            />
          </ctx.ui.SettingsRow>

          <ctx.ui.SettingsRow
            id="settings-location"
            title={t("dialog.project.location")}
            description={
              <Show when={locationHint() !== ""}>
                <span class={CLASSES.muted}>{locationHint()}</span>
              </Show>
            }
          >
            <div class={CLASSES.field}>
              <div class={CLASSES.row}>
                <ctx.ui.TextInput
                  label={t("dialog.project.location")}
                  value={locationText()}
                  placeholder={defaultLocation()}
                  invalid={locationError() !== ""}
                  onInput={(value) => {
                    setLocationText(value)
                    if (locationError() !== "") setLocationError("")
                  }}
                  onSubmit={() => storeLocation(locationText())}
                />
                <Show when={ctx.desktop}>
                  <ctx.ui.Button icon="folder" size="small" onClick={() => void pick("location")}>
                    {t("common.browse")}
                  </ctx.ui.Button>
                </Show>
                <ctx.ui.Button size="small" onClick={() => storeLocation(locationText())}>
                  {t("settings.change")}
                </ctx.ui.Button>
              </div>
              <Show when={locationError() !== ""}>
                <span class={CLASSES.error}>{errorText(locationError())}</span>
              </Show>
            </div>
          </ctx.ui.SettingsRow>
        </ctx.ui.SettingsSection>
      </ctx.ui.SettingsLayout>
    )
  }

  return {
    id: "settings",
    icon: "folder-add-left",
    get title(): string {
      return t("command.settings.title")
    },
    // Indexed without mounting the page: the ids match the rows' `id`, so a search pick reveals its row.
    get entries() {
      return [
        { id: "settings", title: t("settings.title"), description: t("settings.description") },
        {
          id: "settings-root",
          title: t("settings.root"),
          description: t("home.rootPending"),
          keywords: "root folder carpeta raiz scratch chats",
        },
        {
          id: "settings-show-actions",
          title: t("settings.showActions"),
          description: t("settings.showActions.description"),
          keywords: "actions adopt delete palette",
        },
        {
          id: "settings-location",
          title: t("dialog.project.location"),
          description: t("dialog.project.locationPlaceholder"),
          keywords: "projects location carpeta proyectos",
        },
      ]
    },
    render: () => <Settings />,
  }
}
