export type ScriptureBrowseMode = 'chapter' | 'continuous'

/** Only the string `'continuous'` opts in; anything else is the chapter default. */
export function normalizeScriptureBrowseMode(value: unknown): ScriptureBrowseMode {
  return value === 'continuous' ? 'continuous' : 'chapter'
}
