import { parseChordSymbol, pitchClassToLetter, transposeChord } from './chordParse'
import type { Accidental, NotationSystem, ParsedChordValue, PitchClass } from './types'

const NASHVILLE: Record<PitchClass, string> = {
  0: '1',
  1: 'b2',
  2: '2',
  3: 'b3',
  4: '3',
  5: '4',
  6: 'b5',
  7: '5',
  8: 'b6',
  9: '6',
  10: 'b7',
  11: '7'
}

const ROMAN_MAJOR: Record<PitchClass, string> = {
  0: 'I',
  1: 'bII',
  2: 'II',
  3: 'bIII',
  4: 'III',
  5: 'IV',
  6: 'bV',
  7: 'V',
  8: 'bVI',
  9: 'VI',
  10: 'bVII',
  11: 'VII'
}

function qualitySuffix(quality: string, extensions: string[]): string {
  if (quality === 'nc') return ''
  if (quality === 'maj') return extensions.join('')
  if (quality === 'min') return `m${extensions.join('')}`
  return `${quality}${extensions.join('')}`
}

function degreeFromKey(pc: PitchClass, keyRoot: PitchClass): PitchClass {
  return ((((pc - keyRoot) % 12) + 12) % 12) as PitchClass
}

/**
 * Render a chord value without rewriting sourceToken. Unsupported chords always emit sourceToken.
 */
export function renderChord(
  chord: ParsedChordValue,
  system: NotationSystem,
  options: { keyRoot?: PitchClass; prefer?: Accidental | null } = {}
): string {
  if (chord.status !== 'ok' || chord.quality === 'nc') {
    return chord.quality === 'nc' ? chord.sourceToken || 'N.C.' : chord.sourceToken
  }

  const prefer = options.prefer ?? chord.accidental
  let head: string
  if (system === 'letter') {
    head = pitchClassToLetter(chord.root, prefer)
  } else if (system === 'nashville') {
    const keyRoot = options.keyRoot ?? 0
    head = NASHVILLE[degreeFromKey(chord.root, keyRoot)]!
  } else {
    const keyRoot = options.keyRoot ?? 0
    const roman = ROMAN_MAJOR[degreeFromKey(chord.root, keyRoot)]!
    head = chord.quality === 'min' ? roman.toLowerCase() : roman
  }

  const suffix = qualitySuffix(chord.quality, chord.extensions)
  let out = `${head}${suffix}`
  if (chord.bass) {
    const bassPrefer = chord.bass.accidental ?? prefer
    const bassLetter =
      system === 'letter'
        ? pitchClassToLetter(chord.bass.root, bassPrefer)
        : system === 'nashville'
          ? NASHVILLE[degreeFromKey(chord.bass.root, options.keyRoot ?? 0)]!
          : ROMAN_MAJOR[degreeFromKey(chord.bass.root, options.keyRoot ?? 0)]!
    out += `/${bassLetter}`
  }
  return out
}

export function transposeAndRender(
  sourceToken: string,
  semitones: number,
  system: NotationSystem,
  options?: { keyRoot?: PitchClass; prefer?: Accidental | null }
): { chord: ParsedChordValue; rendered: string } {
  const chord = transposeChord(parseChordSymbol(sourceToken), semitones)
  return { chord, rendered: renderChord(chord, system, options) }
}
