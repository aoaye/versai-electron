export type ScriptureViewerColumns = 1 | 2

/** Anything other than `2` is the one-column default, including missing persisted values. */
export function normalizeScriptureViewerColumns(value: unknown): ScriptureViewerColumns {
  return value === 2 ? 2 : 1
}
