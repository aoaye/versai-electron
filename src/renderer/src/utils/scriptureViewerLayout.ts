import type { ScriptureViewerColumns } from '../../../shared/scriptureViewerColumns'

export type VerseArrowKey = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight'

/** Picker chips stay sequential. Viewer uses the column setting. */
export type VerseArrowLayout = 'sequence' | ScriptureViewerColumns

export function splitIntoViewerColumns<T>(items: T[], columns: ScriptureViewerColumns): T[][] {
  if (columns === 1 || items.length <= 1) return [items]
  const half = Math.ceil(items.length / 2)
  return [items.slice(0, half), items.slice(half)]
}

export function columnStride(verseCount: number, columns: ScriptureViewerColumns): number {
  if (columns === 1 || verseCount < 1) return 0
  return Math.ceil(verseCount / columns)
}

function clampVerse(verse: number, verseCount: number): number {
  return Math.min(verseCount, Math.max(1, verse))
}

/**
 * Next verse for an arrow key, or `null` when the chord is a consumed no-op
 * (single-column Left/Right, or a two-column jump that would leave the chapter).
 */
export function nextVerseFromArrow(args: {
  origin: number
  verseCount: number
  key: VerseArrowKey
  layout: VerseArrowLayout
}): number | null {
  const { origin, verseCount, key, layout } = args
  if (verseCount < 1) return null

  if (layout === 'sequence') {
    const delta = key === 'ArrowUp' || key === 'ArrowLeft' ? -1 : 1
    return clampVerse(origin + delta, verseCount)
  }

  if (key === 'ArrowUp' || key === 'ArrowDown') {
    const delta = key === 'ArrowDown' ? 1 : -1
    return clampVerse(origin + delta, verseCount)
  }

  const stride = columnStride(verseCount, layout)
  if (stride === 0) return null
  const next = origin + (key === 'ArrowRight' ? stride : -stride)
  if (next < 1 || next > verseCount) return null
  return next
}
