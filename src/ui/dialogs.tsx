import type { Context, SetupContext } from "@opencode/plugin/gui"
import { createSignal, Show, type JSX, type Setter } from "solid-js"
import type { createConversion } from "../flows/conversion.ts"
import type { createProjects } from "../flows/projects.ts"
import { suggestedName } from "../shared/actions.ts"
import type { SettingsPort, SessionsPort } from "../shared/types.ts"
import {
  applyField,
  errorField,
  fieldError,
  initialForm,
  previewPath,
  projectDialogSeed,
  validateForm,
  type DialogField,
  type DialogForm,
} from "./dialog-model.ts"
import { CLASSES } from "./styles.ts"

// The two project dialogs, opened over the app: Start New Project and Convert to Project. Each is
// one `ctx.dialogs.open` render of the host's own dialog and fields, with the form state and the
// pure validation in ./dialog-model.ts. Nothing here touches the disk before the pure checks pass:
// `projects.checkTarget`/`projects.create` and `conversion.run` do the rest.
//
// No subtitle: the fields and the primary button say what happens, and a line that restates them is
// one more thing to read (Rune's dialogs, docs/PARITY.md). The copy is Rune's, key for key.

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
 * What the one Convert dialog calls: the facade that dispatches on the origin, and the session
 * whose folder the dialog shows. `settings` is optional so a caller without the port still
 * compiles: with it, the dialog opens on the saved location instead of the root.
 */
export interface ConvertDialogDeps {
  conversion: ReturnType<typeof createConversion>
  sessions: SessionsPort
  settings?: SettingsPort
}

/** Start New Project: a name, a parent folder, and the folder is created with a repository. */
export function openProjectDialog(ctx: DialogContext, deps: ProjectDialogDeps): void {
  // No synchronous seed: `defaultLocation` is the one place that decides, so the configured root
  // (when it is usable) wins over an older saved location instead of being skipped by a prefill.
  const [form, setForm] = createSignal<DialogForm>(initialForm("project"))
  const [code, setCode] = createSignal<string | null>(null)
  const [busy, setBusy] = createSignal(false)

  const edit = (field: DialogField) => (value: string) => {
    setForm((current) => applyField(current, field, value))
    setCode(null)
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
      setCode(valid.code)
      return
    }
    setCode(null)
    setBusy(true)
    try {
      const target = await deps.projects.checkTarget(valid.value)
      if (!target.ok) {
        setCode(target.code)
        return
      }
      // A folder that already exists is this flow's own message, not a generic failure.
      if (target.value.exists) {
        setCode("name.exists")
        return
      }
      const created = await deps.projects.create(valid.value)
      if (!created.ok) {
        setCode(created.code)
        return
      }
      handle.close()
      // Only a real failure warns: with git turned off in settings there is no warning and no
      // toast. The detail is the actual reason (git's output, a spawn message) when the flow
      // has one; otherwise the catalog says it.
      if (created.value.warning !== undefined) {
        const detail = created.value.warningDetail
        ctx.toast.show({
          title: ctx.t("toast.projectNoGit"),
          description:
            detail !== undefined && detail !== ""
              ? detail
              : errorText(ctx, created.value.warning),
        })
      }
    } catch (cause) {
      setCode(failureCode(cause))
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
      <div class={CLASSES.dialog + " sc-anim-in"}>
        <Field ctx={ctx} label={ctx.t("dialog.project.name")} error={nameCode()}>
          <ctx.ui.TextInput
            class={CLASSES.inputFull}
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
        </Field>
        <Field ctx={ctx} label={ctx.t("dialog.project.location")} error={locationCode()}>
          <div class={CLASSES.row + " " + CLASSES.rowWrap}>
            <ctx.ui.TextInput
              class={CLASSES.input}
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
        </Field>
        <Show when={previewPath(form()) !== ""}>
          <Field ctx={ctx} label={ctx.t("dialog.project.preview")} muted>
            <span>{previewPath(form())}</span>
          </Field>
        </Show>
        <Show when={failure()}>
          {(failed) => (
            <span class={CLASSES.error} role="alert">
              {errorText(ctx, failed())}
            </span>
          )}
        </Show>
      </div>
    </ctx.ui.Dialog>
  ))

  // A default parent is a convenience only: the answer is dropped if the user types or picks
  // while it is on its way, and the field stays editable afterwards.
  void fillDefaultLocation(deps.projects, () => form(), setForm)
}

/**
 * Convert to Project: one dialog for both origins. The facade decides whether the conversation
 * is copied (a chat folder) or moved (the root conversation); the fields are the same either way.
 */
export function openConvertDialog(ctx: DialogContext, deps: ConvertDialogDeps): void {
  const session = deps.sessions.current()
  if (!session) return
  const sessionId = session.id
  // Read-only: the folder the chat lives in now. The dialog never edits it.
  const from = session.directory
  const name = suggestedName(session, from)
  const seed = projectSeed(deps.settings, name)

  const [form, setForm] = createSignal<DialogForm>(
    initialForm("convert", { name, location: seed.location, root: seed.root }),
  )
  const [code, setCode] = createSignal<string | null>(null)
  const [busy, setBusy] = createSignal(false)

  const edit = (field: DialogField) => (value: string) => {
    setForm((current) => applyField(current, field, value))
    setCode(null)
  }
  const nameCode = () => fieldError(form(), "name", code())
  const locationCode = () => fieldError(form(), "location", code())
  // Only a name or location code paints a field; a copy or move failure is dialog-level.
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
      setCode(valid.code)
      return
    }
    setCode(null)
    setBusy(true)
    try {
      // Both variants verify the server's answer before reporting success, so a false success
      // never closes this dialog: a move that did not land comes back as move.failed.
      const converted = await deps.conversion.run(sessionId, valid.value)
      if (!converted.ok) {
        setCode(converted.code)
        return
      }
      dialog.close()
      if (converted.value.variant === "move") {
        ctx.toast.show({ title: ctx.t("toast.adopted"), description: converted.value.directory })
      } else {
        ctx.toast.show({ title: ctx.t("toast.converted", { name: valid.value.name }), variant: "success" })
      }
    } catch (cause) {
      setCode(failureCode(cause))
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
      <div class={CLASSES.dialog + " sc-anim-in"}>
        <Field ctx={ctx} label={ctx.t("dialog.convert.from")} muted>
          <span>{from}</span>
        </Field>
        <Field ctx={ctx} label={ctx.t("dialog.convert.name")} error={nameCode()}>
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
        </Field>
        <Field ctx={ctx} label={ctx.t("dialog.convert.location")} error={locationCode()}>
          <div class={CLASSES.row}>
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
        </Field>
        <Show when={previewPath(form()) !== ""}>
          <Field ctx={ctx} label={ctx.t("dialog.convert.preview")} muted>
            <span>{previewPath(form())}</span>
          </Field>
        </Show>
        <Show when={failure()}>
          {(failed) => (
            <span class={CLASSES.error} role="alert">
              {errorText(ctx, failed())}
            </span>
          )}
        </Show>
      </div>
    </ctx.ui.Dialog>
  ))
}

/**
 * One labeled field of a dialog: the words above it, its control, and its own error line. Rune's
 * dialogs label every field; `TextInput`'s `label` is only the accessible name, so without this
 * the field would have no visible name.
 */
function Field(props: {
  ctx: Context
  label: string
  error?: string | null
  muted?: boolean
  children: JSX.Element
}): JSX.Element {
  return (
    <div class={CLASSES.field}>
      <span class={props.muted ? CLASSES.muted : undefined}>{props.label}</span>
      {props.children}
      <Show when={props.error}>
        {(fieldCode) => (
          <span class={CLASSES.error} role="alert">
            {errorText(props.ctx, fieldCode())}
          </span>
        )}
      </Show>
    </div>
  )
}

// An exception from a host call, as a catalog code. The Ipc bridge rejects with
// `Ipc "<id>" is unavailable: <reason>` when the plugin's main entry did not register, and a
// filesystem call rejects with a Node error. The real cause is kept in the console; only a code
// the catalog carries can say more than the generic failure.
function failureCode(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : String(cause)
  console.error("[scratch-chat] dialog action failed:", cause)
  if (/is unavailable|calls only its own main entry/i.test(message)) return "ipc.unavailable"
  if (/EACCES|EPERM|access is denied|permission denied/i.test(message)) return "path.notWritable"
  if (/ECONNREFUSED|ECONNRESET|fetch failed|network/i.test(message)) return "network.error"
  return "unknown"
}

// `error.<code>` in the user's language. A code the catalog does not carry reads back as its own
// key, which is shown as the generic failure rather than as "error.something".
function errorText(ctx: Context, code: string | null): string {
  if (code === null || code === "") return ""
  const key = "error." + code
  const text = ctx.t(key)
  return text === key ? ctx.t("error.unknown") : text
}

// The parent folder and root a project dialog opens on, or empty strings when the port has none
// or refuses to answer. The root is carried into the form so the final folder (parent + name) is
// validated too, not just the parent (see projectDialogSeed).
function projectSeed(
  port: SettingsPort | undefined,
  name: string,
): { location: string; root: string } {
  if (!port) return { location: "", root: "" }
  try {
    const settings = port.settings()
    return projectDialogSeed(settings.location, settings.root, name)
  } catch {
    return { location: "", root: "" }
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