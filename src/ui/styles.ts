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
  /** A row that wraps its items onto the next line instead of overflowing. */
  rowWrap: "sc-row-wrap",
  /** Secondary text, dimmed by opacity rather than a color. */
  muted: "sc-muted",
  /** Error text: the theme's danger color when the host token exists, else `#d33`. */
  error: "sc-error",
  /** Warning text: the theme's warning color when the host token exists. */
  warning: "sc-warning",
  /** One form field: a label above its control, stacked. */
  field: "sc-field",
  /** A text field sharing a row: it takes the free width and shrinks before the buttons. */
  input: "sc-input",
  /** A text field alone on its line: full width, still able to shrink inside a narrow dialog. */
  inputFull: "sc-input-full",
  /** A row of buttons aligned to the end of the line. */
  actions: "sc-actions",
  /** A button group that may shrink and wrap inside a narrow row. */
  actionsWrap: "sc-actions-wrap",
  /** Dialog content: 320px–480px wide. */
  dialog: "sc-dialog",
  /** Settings page: at most 640px wide. */
  settings: "sc-settings",
  /** A keyboard shortcut as a small monospaced chip. */
  kbd: "sc-kbd",
  /** The thin strip under the window content: compact actions and, when present, a warning. */
  statusbar: "sc-statusbar",
  /** One action in the status bar: a small icon and its label, quiet until hovered or focused. */
  statusbarItem: "sc-statusbar-item",
  /** The root warning that follows the status bar actions. */
  statusbarWarning: "sc-statusbar-warning",
  /** A subtle entrance: 150ms fade and 2px rise, off under reduced motion. */
  animIn: "sc-anim-in",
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

/* A row that wraps onto a second line when its controls no longer fit side by side. */
.sc-row-wrap {
  flex-wrap: wrap;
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

/*
 * A text field sharing a row with buttons: it takes the free width and may shrink below its
 * content width, so a long path is clipped by the field instead of pushing the buttons out.
 */
.sc-input {
  flex: 1 1 160px;
  min-width: 0;
  text-overflow: ellipsis;
}

/* A text field on its own line: it fills the content width and never pushes the dialog wider. */
.sc-input-full {
  width: 100%;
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

/* A button group that may shrink and wrap inside a narrow row, so no button leaves the container. */
.sc-actions-wrap {
  flex-wrap: wrap;
  min-width: 0;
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

/*
 * The thin strip under the window content: compact actions first, then the root warning when there
 * is one. The height stays at a status bar's 24px, and the row never stretches the actions.
 */
.sc-statusbar {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  min-width: 0;
  min-height: 24px;
  font-size: 12px;
  line-height: 1;
}

/* One status bar action: a small icon and its label, quiet until hovered or focused. */
.sc-statusbar-item {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 4px;
  height: 20px;
  padding: 0 6px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: inherit;
  font: inherit;
  white-space: nowrap;
  cursor: pointer;
}

.sc-statusbar-item:hover {
  background: var(--v2-overlay-simple-overlay-hover, rgb(127 127 127 / 12%));
}

.sc-statusbar-item:focus-visible {
  outline: 1px solid var(--v2-border-border-base, currentColor);
  outline-offset: -1px;
}

/* The root warning after the actions: it takes the rest of the line and may shrink. */
.sc-statusbar-warning {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  gap: 8px;
  min-width: 0;
  margin-left: 4px;
  overflow-wrap: anywhere;
}

/*
 * Entrance motion for a view or a row that appears after the first paint.
 *
 * Duration and easing follow the host's tab transitions: 150ms sits in their 140–165ms range
 * and cubic-bezier(0.2, 0, 0, 1) is copied verbatim from their easing
 * (packages/app/src/shell/titlebar/tab-groups.css:177,193-195). Only opacity and transform
 * animate, so it neither reflows nor shifts layout when the host flips horizontal↔vertical.
 *
 * Reduced motion: the host mirrors the user's setting onto <html data-motion="reduce"|"full">
 * (packages/app/src/settings/model.tsx:495-503). With no attribute yet, the system's reduce
 * preference turns the animation off; an explicit "full" re-enables it (its higher specificity
 * beats the media rule) and an explicit "reduce" keeps it off.
 */
.sc-anim-in {
  animation: sc-enter 150ms cubic-bezier(0.2, 0, 0, 1) both;
}

@keyframes sc-enter {
  from {
    opacity: 0;
    transform: translateY(2px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .sc-anim-in {
    animation: none;
  }
}

:root[data-motion="full"] .sc-anim-in {
  animation: sc-enter 150ms cubic-bezier(0.2, 0, 0, 1) both;
}

:root[data-motion="reduce"] .sc-anim-in {
  animation: none;
}
`
