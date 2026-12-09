import type { Context, SetupContext } from "@opencode/plugin/gui"
import { createSignal, Show, type Setter } from "solid-js"
import type { createConvert } from "../flows/convert.ts"
import type { createProjects } from "../flows/projects.ts"
import { suggestedName } from "../shared/actions.ts"
import type { SettingsPort, SessionsPort } from "../shared/types.ts"
import {
  applyField,
  errorField,
  fieldError,
  initialForm,
  previewPath,
  validateForm,
  type DialogField,
  type DialogForm,
} from "./dialog-model.ts"
import { CLASSES } from "./styles.ts"

// The two project dialogs, opened over the app: Start New Project and Convert to Project. Each is
// one `ctx.dialogs.open` render of the host's own dialog and fields, with the form state and the
// pure validation in ./dialog-model.ts. Nothing here touches the disk before the pure checks pass:
// `projects.checkTarget`/`projects.create` and `convert.plan`/`convert.run` do the rest.

/**
 * The context a dialog reads: the host's APIs, without demanding any declared store. A
 * `SetupContext` of any plugin fits, as the SDK requires its type argument.
 */
export type DialogContext = SetupContext<{}>

/** What the project dialog calls. */
export interface ProjectDialogDeps {
  projects: ReturnType<typeof createProjects>
  settings: SettingsPort
}

/**
 * What the convert dialog calls. `settings` is optional so a caller without the port still
 * compiles: with it, the dialog opens on the saved location, as Rune did.
 */
export interface ConvertDialogDeps {
  convert: ReturnType<typeof createConvert>
  sessions: SessionsPort
  settings?: SettingsPort
}

/** Start New Project: a name, a parent folder, and the folder is created with a repository. */
export function openProjectDialog(ctx: DialogContext, deps: ProjectDialogDeps): void {
  const [form, setForm] = createSignal<DialogForm>(
    initialForm("project", { location: savedLocation(deps.settings) }),
  )
  const [code, setCode] = createSignal<string | null>(null)
  const [detail, setDetail] = createSignal<string | null>(null)
  const [busy, setBusy] = createSignal(false)

  const showError = (next: string, extra?: string) => {
    setCode(next)
    setDetail(extra !== undefined && extra !== "" ? extra : null)
  }
  const clearError = () => {
    setCode(null)
    setDetail(null)
  }
  const edit = (field: DialogField) => (value: string) => {
    setForm((current) => applyField(current, field, value))
    clearError()
  }
  const nameCode = () => fieldError(form(), "name", code())
  const locationCode = () => fieldError(form(), "location", code())
  const failure = () => {
    const current = code()
    return current !== null && errorField(current) === null ? current : null
  }
  const ready = () => !busy() && validateForm(form()).ok

  async function browse(): Promise<void> {
    const desktop = ctx.desktop
    if (!desktop || busy()) return
    try {
      const [picked] = await desktop.pick({ directory: true, title: ctx.t("dialog.project.location") })
      if (typeof picked !== "string" || picked === "") return
      setForm((current) => applyField(current, "location", picked))
      setCode(null)
    } catch {
      // A picker that cannot open leaves the typed location alone.
    }
  }

  async function submit(): Promise<void> {
    if (busy()) return
    const valid = validateForm(form())
    if (!valid.ok) {
      showError(valid.code, valid.detail)
      return
    }
    clearError()
    setBusy(true)
    try {
      const target = await deps.projects.checkTarget(valid.value)
      if (!target.ok) {
        showError(target.code, target.detail)
        return
      }
      if (target.value.exists) {
        showError("name.exists", target.value.directory)
        return
      }
      const created = await deps.projects.create(valid.value)
      if (!created.ok) {
        showError(created.code, created.detail)
        return
      }
      handle.close()
      if (created.value.git === false) ctx.toast.show({ title: ctx.t("toast.projectNoGit") })
    } catch {
      showError("unknown")
    } finally {
      setBusy(false)
    }
  }

  const handle = ctx.dialogs.open((dialog) => (
    <ctx.ui.Dialog
      title={ctx.t("dialog.project.title")}
      footer={
        <div class={CLASSES.actions}>
          <ctx.ui.Button variant="neutral" disabled={busy()} onClick={() => dialog.close()}>
            {ctx.t("dialog.project.cancel")}
          </ctx.ui.Button>
          <ctx.ui.Button
            variant="contrast"
            busy={busy()}
            disabled={!ready()}
            onClick={() => void submit()}
          >
            {busy() ? ctx.t("common.working") : ctx.t("dialog.project.confirm")}
          </ctx.ui.Button>
        </div>
      }
    >
      <div class={CLASSES.dialog}>
        <ctx.ui.TextInput
          label={ctx.t("dialog.project.name")}
          placeholder={ctx.t("dialog.project.namePlaceholder")}
          size="large"
          autofocus
          value={form().name}
          invalid={nameCode() !== null}
          disabled={busy()}
          onInput={edit("name")}
          onSubmit={() => void submit()}
        />
        <Show when={nameCode()}>
          {(fieldCode) => (
            <p class={CLASSES.error} role="alert">
              {errorText(ctx, fieldCode())}
            </p>
          )}
        </Show>
        <div class={CLASSES.field}>
          <ctx.ui.TextInput
            label={ctx.t("dialog.project.location")}
            placeholder={ctx.t("dialog.project.locationPlaceholder")}
            size="large"
            value={form().location}
            invalid={locationCode() !== null}
            disabled={busy()}
            onInput={edit("location")}
            onSubmit={() => void submit()}
          />
          <ctx.ui.Button
            size="small"
            variant="neutral"
            icon="folder"
            disabled={busy() || !ctx.desktop}
            onClick={() => void browse()}
          >
            {ctx.t("dialog.project.browse")}
          </ctx.ui.Button>
        </div>
        <Show when={locationCode()}>
          {(fieldCode) => (
            <p class={CLASSES.error} role="alert">
              {errorText(ctx, fieldCode())}
            </p>
          )}
        </Show>
        <Show when={previewPath(form()) !== ""}>
          <div class={CLASSES.field}>
            <span class={CLASSES.muted}>{ctx.t("dialog.project.preview")}</span>
            <span>{previewPath(form())}</span>
          </div>
        </Show>
        <Show when={failure()}>
          {(failed) => (
            <p class={CLASSES.error} role="alert">
              {errorText(ctx, failed())}
              <Show when={detail()}>
                {(extra) => <span class={CLASSES.muted}>{" " + extra()}</span>}
              </Show>
            </p>
          )}
        </Show>
      </div>
    </ctx.ui.Dialog>
  ))

  // A default parent is a convenience only: a saved location already fills the field, and the
  // answer is dropped if the user types or picks meanwhile.
  void fillDefaultLocation(deps.projects, () => form(), setForm)
}

/** Convert to Project: copy this scratch chat into a folder of its own and move the session. */
export function openConvertDialog(ctx: DialogContext, deps: ConvertDialogDeps): void {
  const session = deps.sessions.current()
  if (!session) return
  const sessionId = session.id
  const from = session.directory

  const [form, setForm] = createSignal<DialogForm>(
    initialForm("convert", { name: suggestedName(session, from), location: savedLocation(deps.settings) }),
  )
  const [code, setCode] = createSignal<string | null>(null)
  const [detail, setDetail] = createSignal<string | null>(null)
  const [busy, setBusy] = createSignal(false)

  const showError = (next: string, extra?: string) => {
    setCode(next)
    setDetail(extra !== undefined && extra !== "" ? extra : null)
  }
  const clearError = () => {
    setCode(null)
    setDetail(null)
  }
  const edit = (field: DialogField) => (value: string) => {
    setForm((current) => applyField(current, field, value))
    clearError()
  }
  const nameCode = () => fieldError(form(), "name", code())
  const locationCode = () => fieldError(form(), "location", code())
  const failure = () => {
    const current = code()
    return current !== null && errorField(current) === null ? current : null
  }
  const ready = () => !busy() && validateForm(form()).ok

  async function browse(): Promise<void> {
    const desktop = ctx.desktop
    if (!desktop || busy()) return
    try {
      const [picked] = await desktop.pick({ directory: true, title: ctx.t("dialog.convert.location") })
      if (typeof picked !== "string" || picked === "") return
      setForm((current) => applyField(current, "location", picked))
      setCode(null)
    } catch {
      // A picker that cannot open leaves the typed location alone.
    }
  }

  async function submit(): Promise<void> {
    if (busy()) return
    const valid = validateForm(form())
    if (!valid.ok) {
      showError(valid.code, valid.detail)
      return
    }
    clearError()
    setBusy(true)
    try {
      const planned = await deps.convert.plan(sessionId, valid.value)
      if (!planned.ok) {
        showError(planned.code, planned.detail)
        return
      }
      const moved = await deps.convert.run(planned.value)
      if (!moved.ok) {
        showError(moved.code, moved.detail)
        return
      }
      dialog.close()
      ctx.toast.show({ title: ctx.t("toast.converted", { name: valid.value.name }), variant: "success" })
    } catch {
      showError("unknown")
    } finally {
      setBusy(false)
    }
  }

  const dialog = ctx.dialogs.open((dialogHandle) => (
    <ctx.ui.Dialog
      title={ctx.t("dialog.convert.title")}
      footer={
        <div class={CLASSES.actions}>
          <ctx.ui.Button variant="neutral" disabled={busy()} onClick={() => dialogHandle.close()}>
            {ctx.t("dialog.convert.cancel")}
          </ctx.ui.Button>
          <ctx.ui.Button
            variant="contrast"
            busy={busy()}
            disabled={!ready()}
            onClick={() => void submit()}
          >
            {busy() ? ctx.t("common.working") : ctx.t("dialog.convert.confirm")}
          </ctx.ui.Button>
        </div>
      }
    >
      <div class={CLASSES.dialog}>
        <div class={CLASSES.field}>
          <span class={CLASSES.muted}>{ctx.t("dialog.convert.from")}</span>
          <span>{from}</span>
        </div>
        <ctx.ui.TextInput
          label={ctx.t("dialog.convert.name")}
          placeholder={ctx.t("dialog.convert.namePlaceholder")}
          size="large"
          autofocus
          value={form().name}
          invalid={nameCode() !== null}
          disabled={busy()}
          onInput={edit("name")}
          onSubmit={() => void submit()}
        />
        <Show when={nameCode()}>
          {(fieldCode) => (
            <p class={CLASSES.error} role="alert">
              {errorText(ctx, fieldCode())}
            </p>
          )}
        </Show>
        <div class={CLASSES.field}>
          <ctx.ui.TextInput
            label={ctx.t("dialog.convert.location")}
            placeholder={ctx.t("dialog.convert.locationPlaceholder")}
            size="large"
            value={form().location}
            invalid={locationCode() !== null}
            disabled={busy()}
            onInput={edit("location")}
            onSubmit={() => void submit()}
          />
          <ctx.ui.Button
            size="small"
            variant="neutral"
            icon="folder"
            disabled={busy() || !ctx.desktop}
            onClick={() => void browse()}
          >
            {ctx.t("dialog.convert.browse")}
          </ctx.ui.Button>
        </div>
        <Show when={locationCode()}>
          {(fieldCode) => (
            <p class={CLASSES.error} role="alert">
              {errorText(ctx, fieldCode())}
            </p>
          )}
        </Show>
        <Show when={previewPath(form()) !== ""}>
          <div class={CLASSES.field}>
            <span class={CLASSES.muted}>{ctx.t("dialog.convert.preview")}</span>
            <span>{previewPath(form())}</span>
          </div>
        </Show>
        <Show when={failure()}>
          {(failed) => (
            <p class={CLASSES.error} role="alert">
              {errorText(ctx, failed())}
              <Show when={detail()}>
                {(extra) => <span class={CLASSES.muted}>{" " + extra()}</span>}
              </Show>
            </p>
          )}
        </Show>
      </div>
    </ctx.ui.Dialog>
  ))
}

// `error.<code>` in the user's language. A code the catalog does not carry reads back as its own
// key, which is shown as the generic failure rather than as "error.something".
function errorText(ctx: Context, code: string | null): string {
  if (code === null || code === "") return ""
  const key = "error." + code
  const text = ctx.t(key)
  return text === key ? ctx.t("error.unknown") : text
}

// The saved parent folder, or "" when the port has none (or refuses to answer).
function savedLocation(port: SettingsPort | undefined): string {
  if (!port) return ""
  try {
    const location = port.settings().location
    return typeof location === "string" && location !== "" ? location : ""
  } catch {
    return ""
  }
}

// Fills the project dialog's location once the host answers with the default parent, unless the
// user already typed or picked one while it was on its way.
async function fillDefaultLocation(
  projects: ReturnType<typeof createProjects>,
  form: () => DialogForm,
  setForm: Setter<DialogForm>,
): Promise<void> {
  try {
    const fallback = await projects.defaultLocation()
    if (typeof fallback !== "string" || fallback === "") return
    if (form().location.trim() !== "") return
    setForm((current) => applyField(current, "location", fallback))
  } catch {
    // Without a default the field stays empty and the picker or the keyboard fills it.
  }
}
