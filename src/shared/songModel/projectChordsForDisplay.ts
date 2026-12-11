import { pitchClassToLetter, transposeChord } from './chordParse'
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

export function resolveSectionChordKey(
  doc: SongEditorDocument,
  projection: SongEditorProjectionState,
  concertKey: string
): { concertKey: string; displayKey: string } | null {
  const section = pitchClassFromKey(concertKey)
  const base = pitchClassFromKey(
    doc.structure.version.meta.defaultKey ?? doc.structure.version.meta.originalKey
  )
  const display = pitchClassFromKey(projection.displayKey)
  if (section === null) return null
  const delta = base === null || display === null ? 0 : display - base
  const shifted = ((((section + delta) % 12) + 12) % 12) as import('./types').PitchClass
  const suffix = /(?:minor|m)$/i.test(concertKey.trim()) ? 'm' : ''
  return {
    concertKey,
    displayKey:
      delta === 0
        ? concertKey
        : pitchClassToLetter(
            shifted,
            projection.enharmonicPrefer ?? (concertKey.includes('b') ? 'b' : '#')
          ) + suffix
  }
}

export function projectChordsForDisplay(
  doc: SongEditorDocument,
  projection: SongEditorProjectionState,
  sectionConcertKey?: string
): Array<{ chordId: string; lineId: string; rendered: string; chord: ParsedChordValue }> {
  const global = computeDisplaySemitones(doc, projection)
  const baseline = doc.structure.version.meta.defaultKey ?? doc.structure.version.meta.originalKey
  const section = sectionConcertKey
    ? resolveSectionChordKey(doc, projection, sectionConcertKey)
    : null
  const base = pitchClassFromKey(baseline)
  const sectionRoot = pitchClassFromKey(section?.concertKey)
  const modulation = sectionRoot === null || base === null ? 0 : sectionRoot - base
  const capofrets = Math.max(0, Math.floor(Number(projection.capo)) || 0)
  const keyRoot = pitchClassFromKey(section?.displayKey ?? projection.displayKey ?? baseline) ?? 0
  const semitones = global + modulation
  const notationRoot = ((((keyRoot - capofrets) % 12) + 12) % 12) as import('./types').PitchClass

  return doc.structure.chords.map((event) => {
    const transposed = transposeChord(event.chord, semitones)
    return {
      chordId: event.id,
      lineId: event.lineId,
      chord: transposed,
      rendered: renderChord(transposed, projection.notationSystem, {
        keyRoot: notationRoot,
        prefer: projection.enharmonicPrefer ?? transposed.accidental
      })
    }
  })
}
