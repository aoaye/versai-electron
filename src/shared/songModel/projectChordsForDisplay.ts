import { transposeChord } from './chordParse'
import { renderChord } from './chordRender'
import type { ParsedChordValue } from './types'
import {
  pitchClassFromKey,
  type SongEditorDocument,
  type SongEditorProjectionState
} from './editorTypes'

function normalizeSemitones(raw: number): number {
  const n = ((raw % 12) + 12) % 12
  return n > 6 ? n - 12 : n
}

/**
 * Concert baseline = defaultKey ?? originalKey.
 * semitones = pitchClass(displayKey) - pitchClass(concertBaseline) - capo
 * Missing resolvable keys → identity (0 semitones). Capo is non-negative frets.
 */
export function computeDisplaySemitones(
  doc: SongEditorDocument,
  projection: SongEditorProjectionState
): number {
  const meta = doc.structure.version.meta
  const concert = pitchClassFromKey(meta.defaultKey ?? meta.originalKey)
  const display = pitchClassFromKey(projection.displayKey ?? meta.defaultKey ?? meta.originalKey)
  if (concert === null || display === null) return 0
  const capo = Math.max(0, Math.floor(Number(projection.capo)) || 0)
  return normalizeSemitones(display - concert - capo)
}

export function projectChordsForDisplay(
  doc: SongEditorDocument,
  projection: SongEditorProjectionState
): Array<{ chordId: string; lineId: string; rendered: string; chord: ParsedChordValue }> {
  const semitones = computeDisplaySemitones(doc, projection)
  const keyRoot =
    pitchClassFromKey(projection.displayKey ?? doc.structure.version.meta.defaultKey) ?? 0

  return doc.structure.chords.map((event) => {
    const transposed = transposeChord(event.chord, semitones)
    return {
      chordId: event.id,
      lineId: event.lineId,
      chord: transposed,
      rendered: renderChord(transposed, projection.notationSystem, {
        keyRoot,
        prefer: projection.enharmonicPrefer ?? transposed.accidental
      })
    }
  })
}
