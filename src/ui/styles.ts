// Plain CSS shipped as one string through the GUI SDK's style registry:
// `ctx.add(Style, styles)`. The bundle cannot import CSS normally (only `?inline`), so the
// stylesheet lives here as a template literal. Every rule is scoped under the plugin's own
// `sc-` classes; nothing targets a bare element, an id, or a host selector, so contributing
// it cannot leak into the host UI. Colors are theme-neutral: a documented `--v2-*` host token
// where one names the semantic role, otherwise `inherit`/`currentColor` and one neutral
// overlay. No `!important`, no animations, no transitions.

/**
 * The class names the plugin's components apply, each paired with the rule in {@link styles}.
 * Reading a class from here instead of a literal keeps the markup and the sheet in step.
 */
export const CLASSES = {
  /** Root container of a plugin view: stacked sections with 8px gaps. */
  root: "sc-root",
  /** Generic vertical stack. */
  col: "sc-col",
  /** Horizontal row, vertically centered, 8px gaps. */
  row: "sc-row",
  /** Secondary text, dimmed by opacity rather than a color. */
  muted: "sc-muted",
  /** Error text: the theme's danger color when the host token exists, else `#d33`. */
  error: "sc-error",
  /** Warning text: the theme's warning color when the host token exists. */
  warning: "sc-warning",
  /** One form field: a label above its control, stacked. */
  field: "sc-field",
  /** A row of buttons aligned to the end of the line. */
  actions: "sc-actions",
  /** Dialog content: 320px–480px wide. */
  dialog: "sc-dialog",
  /** Settings page: at most 640px wide. */
  settings: "sc-settings",
  /** A keyboard shortcut as a small monospaced chip. */
  kbd: "sc-kbd",
} as const

/**
 * The plugin's stylesheet, contributed with `ctx.add(Style, styles)`.
 */
export const styles = `
/* Root container: stacked sections with an 8px rhythm. */
.sc-root {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

/* Generic vertical stack; children keep their own gaps. */
.sc-col {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

/* Horizontal row, vertically centered, 8px gaps. */
.sc-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

/* Secondary text: dimmed with opacity so it follows whatever color the host gives it. */
.sc-muted {
  opacity: 0.7;
}

/* Error text: the theme's danger foreground when the host exposes it, else a neutral red. */
.sc-error {
  color: var(--v2-state-fg-danger, #d33);
}

/* Warning text: the theme's warning foreground when the host exposes it, else a neutral amber. */
.sc-warning {
  color: var(--v2-state-fg-warning, #b45309);
}

/* One form field: its label above its control, stacked and full width. */
.sc-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

/* A row of buttons aligned to the end of the line. */
.sc-actions {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

/* Dialog content: wide enough for a sentence, narrow enough to stay readable. */
.sc-dialog {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 320px;
  max-width: 480px;
}

/* Settings page: one readable column. */
.sc-settings {
  display: flex;
  flex-direction: column;
  gap: 16px;
  max-width: 640px;
  min-width: 0;
}

/* A keyboard shortcut as a small chip in the mono font the host provides. */
.sc-kbd {
  display: inline-block;
  padding: 0 4px;
  border: 1px solid var(--v2-border-border-base, currentColor);
  border-radius: 4px;
  background: var(--v2-overlay-simple-overlay-hover, rgb(127 127 127 / 12%));
  font-family: var(--font-family-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 0.85em;
  line-height: 1.4;
  white-space: nowrap;
}
`
