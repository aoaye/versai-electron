import type { Accidental, ChordBassNote, ParsedChordValue, PitchClass } from './types'

const NOTE_TO_PC: Record<string, PitchClass> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11
}

const SHARP_NAMES: Accidental[] = ['#', '#', '#', '#', '#', '#', '#', '#', '#', '#', '#', '#']
const FLAT_NAMES: Accidental[] = ['b', 'b', 'b', 'b', 'b', 'b', 'b', 'b', 'b', 'b', 'b', 'b']

const LETTER_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const
const LETTER_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const

const QUALITY_ALIASES: Record<string, string> = {
  '': 'maj',
  M: 'maj',
  maj: 'maj',
  major: 'maj',
  m: 'min',
  min: 'min',
  minor: 'min',
  '-': 'min',
  dim: 'dim',
  o: 'dim',
  aug: 'aug',
  '+': 'aug',
  sus: 'sus4',
  sus2: 'sus2',
  sus4: 'sus4'
}

function parseNoteToken(token: string): { root: PitchClass; accidental: Accidental | null } | null {
  const match = /^([A-Ga-g])([#b]?)/.exec(token)
  if (!match) return null
  const letter = match[1]!.toUpperCase()
  const base = NOTE_TO_PC[letter]
  if (base === undefined) return null
  const accidental = (match[2] || null) as Accidental | null
  let pc = base as number
  if (accidental === '#') pc = (pc + 1) % 12
  if (accidental === 'b') pc = (pc + 11) % 12
  return { root: pc as PitchClass, accidental }
}

function normalizeQuality(raw: string): { quality: string; extensions: string[]; ok: boolean } {
  const trimmed = raw.trim()
  if (!trimmed) return { quality: 'maj', extensions: [], ok: true }

  // Common forms: m7, maj7, dim7, sus2, 7, 9, add9, m(maj7)
  const known =
    /^(maj7|maj9|mmaj7|m\(maj7\)|min7|m7|dim7|aug7|sus2|sus4|add9|add11|maj|min|dim|aug|sus|m|M|\+|o|-)?(.*)$/i.exec(
      trimmed
    )
  if (!known) return { quality: trimmed, extensions: [], ok: false }

  const head = known[1] ?? ''
  const rest = (known[2] ?? '').trim()
  const aliasKey = head
  const mapped = QUALITY_ALIASES[aliasKey] ?? QUALITY_ALIASES[aliasKey.toLowerCase()]
  if (mapped) {
    const extensions = rest ? [rest] : []
    return { quality: mapped, extensions, ok: true }
  }

  if (/^\d/.test(trimmed) || trimmed.toLowerCase().startsWith('add')) {
    return { quality: 'maj', extensions: [trimmed], ok: true }
  }

  // Accept m7 / maj7 style concatenated
  const m7 = /^(m|min|maj|dim|aug)?(maj)?(\d+|sus\d+|add\d+)?(.*)$/i.exec(trimmed)
  if (m7) {
    const qRaw = (m7[1] ?? '') + (m7[2] ?? '')
    const quality =
      QUALITY_ALIASES[qRaw] ?? QUALITY_ALIASES[qRaw.toLowerCase()] ?? (qRaw ? qRaw : 'maj')
    const extensions = [m7[3], m7[4]].filter(Boolean) as string[]
    return {
      quality,
      extensions,
      ok: Boolean(QUALITY_ALIASES[qRaw] || QUALITY_ALIASES[qRaw.toLowerCase()] || !qRaw)
    }
  }

  return { quality: trimmed, extensions: [], ok: false }
}

/**
 * Parse a chord symbol into a structured value. Unsupported tokens round-trip via sourceToken.
 */
export function parseChordSymbol(sourceToken: string): ParsedChordValue {
  const token = sourceToken.trim()
  if (!token || token === 'N.C.' || token === 'NC' || /^n\.?c\.?$/i.test(token)) {
    return {
      root: 0,
      accidental: null,
      quality: 'nc',
      extensions: [],
      bass: null,
      sourceToken: token || sourceToken,
      status: 'ok'
    }
  }

  const slashIdx = token.indexOf('/')
  const main = slashIdx >= 0 ? token.slice(0, slashIdx) : token
  const bassRaw = slashIdx >= 0 ? token.slice(slashIdx + 1) : null

  const note = parseNoteToken(main)
  if (!note) {
    return {
      root: 0,
      accidental: null,
      quality: '',
      extensions: [],
      bass: null,
      sourceToken: token,
      status: 'unsupported',
      warning: `Unrecognized chord token: ${token}`
    }
  }

  const noteMatch = /^[A-Ga-g][#b]?/.exec(main)
  const qualityRaw = noteMatch ? main.slice(noteMatch[0].length) : ''
  const { quality, extensions, ok } = normalizeQuality(qualityRaw)

  let bass: ChordBassNote | null = null
  if (bassRaw) {
    const bassNote = parseNoteToken(bassRaw)
    if (!bassNote) {
      return {
        root: note.root,
        accidental: note.accidental,
        quality,
        extensions,
        bass: null,
        sourceToken: token,
        status: 'unsupported',
        warning: `Unrecognized slash bass: ${bassRaw}`
      }
    }
    bass = bassNote
  }

  return {
    root: note.root,
    accidental: note.accidental,
    quality,
    extensions,
    bass,
    sourceToken: token,
    status: ok ? 'ok' : 'unsupported',
    warning: ok ? undefined : `Unsupported chord quality: ${qualityRaw || token}`
  }
}

export function pitchClassToLetter(pc: PitchClass, prefer: Accidental | null = '#'): string {
  return prefer === 'b' ? LETTER_FLAT[pc]! : LETTER_SHARP[pc]!
}

export function transposePitchClass(pc: PitchClass, semitones: number): PitchClass {
  const n = (((pc + semitones) % 12) + 12) % 12
  return n as PitchClass
}

/**
 * Transpose a parsed chord. Unsupported tokens are returned unchanged with a warning preserved.
 * Enharmonic policy: preserve the written accidental preference of the source when present;
 * otherwise prefer sharps for positive transposition and flats for negative.
 */
export function transposeChord(chord: ParsedChordValue, semitones: number): ParsedChordValue {
  if (chord.status !== 'ok' || chord.quality === 'nc') {
    return { ...chord }
  }

  const prefer: Accidental | null =
    chord.accidental ?? (semitones < 0 ? 'b' : semitones > 0 ? '#' : null)

  const root = transposePitchClass(chord.root, semitones)
  const bass = chord.bass
    ? {
        root: transposePitchClass(chord.bass.root, semitones),
        accidental: chord.bass.accidental ?? (prefer === '#' || prefer === 'b' ? prefer : null)
      }
    : null

  void SHARP_NAMES
  void FLAT_NAMES

  return {
    ...chord,
    root,
    accidental: prefer === '#' || prefer === 'b' ? prefer : chord.accidental,
    bass
  }
}
