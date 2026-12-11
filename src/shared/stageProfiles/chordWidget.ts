/**
 * Musician chord Stage widget view-model (VRS-183).
 * Uses VRS-172/173 anchors + projectChordsForDisplay only — no lyric/chord parser.
 */

import type { LyricTrackingDocument } from '../lyricTracking/types'
import {
  projectChordsForDisplay,
  resolveSectionChordKey,
  type PersistedSongStructure,
  type SongEditorDocument,
  type SongEditorProjectionState
} from '../songModel'
import {
  DEFAULT_STAGE_CHORD_WIDGET_OPTIONS,
  type StageChordWidgetOptions,
  type WidgetDataResult
} from './types'

export type MusicianChordRowKind = 'current' | 'lookahead' | 'suggestion'

export interface MusicianChordToken {
  chordId: string
  rendered: string
  /** UTF-16 start into line lyric text when lyric_range; otherwise null. */
  startOffset: number | null
  endOffset: number | null
  unsupported: boolean
}

export interface MusicianChordRow {
  lineId: string
  occurrenceId: string
  sectionLabel: string
  lyricText: string
  chords: MusicianChordToken[]
  kind: MusicianChordRowKind
  instrumentalOnly: boolean
  performanceSummary?: string
}

export interface MusicianChordViewModel {
  rows: MusicianChordRow[]
  contentMode: StageChordWidgetOptions['contentMode']
  /** Human-readable status for degraded chrome. */
  banner: string | null
}

export function normalizeChordWidgetOptions(
  raw: Partial<StageChordWidgetOptions> | null | undefined
): StageChordWidgetOptions {
  const base = DEFAULT_STAGE_CHORD_WIDGET_OPTIONS
  if (!raw || typeof raw !== 'object') return { ...base }
  const notation =
    raw.notationSystem === 'nashville' ||
    raw.notationSystem === 'roman' ||
    raw.notationSystem === 'letter'
      ? raw.notationSystem
      : base.notationSystem
  const contentMode =
    raw.contentMode === 'lyrics' || raw.contentMode === 'chords' || raw.contentMode === 'both'
      ? raw.contentMode
      : base.contentMode
  const lookAhead = Number.isFinite(raw.lookAheadOccurrences)
    ? Math.max(0, Math.min(8, Math.floor(raw.lookAheadOccurrences as number)))
    : base.lookAheadOccurrences
  return {
    displayKey:
      typeof raw.displayKey === 'string' && raw.displayKey.length > 0 ? raw.displayKey : null,
    capo: Math.max(0, Math.floor(Number(raw.capo)) || 0),
    notationSystem: notation,
    enharmonicPrefer:
      raw.enharmonicPrefer === '#' || raw.enharmonicPrefer === 'b' ? raw.enharmonicPrefer : null,
    contentMode,
    lookAheadOccurrences: lookAhead,
    showInstrumentalRows: raw.showInstrumentalRows !== false,
    showAdaptiveSuggestion: raw.showAdaptiveSuggestion !== false
  }
}

function toEditorDoc(structure: PersistedSongStructure): SongEditorDocument {
  return {
    songId: null,
    title: '',
    artist: null,
    composer: null,
    isFavorite: false,
    tags: [],
    structure,
    projectedLyrics: null,
    projectedVerseArrangement: null
  }
}

function toProjection(options: StageChordWidgetOptions): SongEditorProjectionState {
  return {
    displayKey: options.displayKey,
    capo: options.capo,
    notationSystem: options.notationSystem,
    enharmonicPrefer: options.enharmonicPrefer
  }
}

function occurrenceLabel(doc: LyricTrackingDocument, occurrenceId: string): string {
  const occ = doc.occurrencesById[occurrenceId]
  if (!occ) return ''
  return (occ.label?.trim() || occ.type || '').trim()
}

function collectOccurrenceLineIds(doc: LyricTrackingDocument, occurrenceId: string): string[] {
  const ordered: string[] = []
  for (const slide of doc.slides) {
    if (slide.occurrenceId !== occurrenceId) continue
    for (const lineId of slide.lineIds) {
      if (!ordered.includes(lineId)) ordered.push(lineId)
    }
  }
  return ordered
}

function walkLookAheadOccurrenceIds(
  doc: LyricTrackingDocument,
  startOccurrenceId: string,
  depth: number
): string[] {
  const ids: string[] = []
  let current = doc.occurrencesById[startOccurrenceId]
  for (let i = 0; i < depth; i += 1) {
    const nextId = current?.nextOccurrenceId
    if (!nextId) break
    ids.push(nextId)
    current = doc.occurrencesById[nextId]
  }
  return ids
}

/**
 * Tracking docs from `toLyricTrackingDocument` use occurrence-scoped line ids
 * (`${occId}:L${n}`); chord events stay on definition line ids. Map by
 * definitionId + ordinal/occurrenceLineIndex.
 */
function structureLineIdForTrackingLine(
  structure: PersistedSongStructure,
  trackingLineId: string,
  doc: LyricTrackingDocument
): string {
  const tracking = doc.linesById[trackingLineId]
  if (!tracking) return trackingLineId
  const candidates = structure.lines
    .filter((l) => l.definitionId === tracking.definitionId)
    .sort((a, b) => a.ordinal - b.ordinal)
  return candidates[tracking.occurrenceLineIndex]?.id ?? trackingLineId
}

/**
 * Build chord rows for Live (authoritative) + optional look-ahead + suggestion decorate.
 */
export function buildMusicianChordViewModel(input: {
  structure: PersistedSongStructure | null | undefined
  lyricTracking: LyricTrackingDocument | null | undefined
  liveSlideId: string
  /** Adaptive suggestion slide — never replaces Live rows. */
  suggestedSlideId?: string | null
  options?: Partial<StageChordWidgetOptions> | null
  /** Optional service-item display key override (session only). */
  itemDisplayKey?: string | null
}): WidgetDataResult<MusicianChordViewModel> {
  const options = normalizeChordWidgetOptions({
    ...input.options,
    displayKey: input.itemDisplayKey ?? input.options?.displayKey ?? null
  })

  if (!input.structure) {
    return { status: 'missing', reason: 'Song structure unavailable for chord display' }
  }
  if (!input.lyricTracking) {
    return { status: 'missing', reason: 'Lyric tracking document unavailable' }
  }
  if (!input.liveSlideId) {
    return { status: 'empty' }
  }

  const doc = input.lyricTracking
  const trackingSlide = doc.slidesById[input.liveSlideId]
  if (!trackingSlide) {
    return { status: 'missing', reason: 'Live slide not in lyric tracking document' }
  }

  if (doc.sourceRevision && doc.sourceRevision !== input.structure.version.id) {
    return {
      status: 'degraded',
      reason: 'Chord structure version does not match lyric tracking revision',
      value: {
        rows: [],
        contentMode: options.contentMode,
        banner: 'Chord data version mismatch'
      }
    }
  }

  const editorDoc = toEditorDoc(input.structure)
  const projection = toProjection(options)
  const projections = new Map<
    string | undefined,
    Map<string, ReturnType<typeof projectChordsForDisplay>>
  >()
  const chordsForKey = (key?: string): Map<string, ReturnType<typeof projectChordsForDisplay>> => {
    const cached = projections.get(key)
    if (cached) return cached
    const byLine = new Map<string, ReturnType<typeof projectChordsForDisplay>>()
    for (const chord of projectChordsForDisplay(editorDoc, projection, key)) {
      const entries = byLine.get(chord.lineId) ?? []
      entries.push(chord)
      byLine.set(chord.lineId, entries)
    }
    projections.set(key, byLine)
    return byLine
  }

  const chordsById = new Map(input.structure.chords.map((c) => [c.id, c]))
  const structureLines = new Map(input.structure.lines.map((l) => [l.id, l]))
  const rows: MusicianChordRow[] = []
  let unsupportedCount = 0

  const pushOccurrence = (occurrenceId: string, kind: MusicianChordRowKind): void => {
    const label = occurrenceLabel(doc, occurrenceId)
    const occurrence = input.structure!.occurrences.find((item) => item.id === occurrenceId)
    const arrangement = input.structure!.arrangements.find(
      (item) => item.id === occurrence?.arrangementId
    )
    const performance = { ...arrangement?.performance, ...occurrence?.performance }
    const sectionKey = performance.concertKey
      ? resolveSectionChordKey(editorDoc, projection, performance.concertKey)
      : null
    const byLine = chordsForKey(sectionKey?.concertKey)
    let summary = [
      sectionKey?.displayKey ?? performance.concertKey,
      performance.tempoBpm ? `${performance.tempoBpm} BPM` : null,
      performance.timeSignature,
      performance.bars ? `${performance.bars} bars` : null,
      performance.cue
    ]
      .filter(Boolean)
      .join(' · ')
    for (const trackingLineId of collectOccurrenceLineIds(doc, occurrenceId)) {
      const structureLineId = structureLineIdForTrackingLine(input.structure!, trackingLineId, doc)
      const structureLine = structureLines.get(structureLineId)
      const trackingLine = doc.linesById[trackingLineId]
      const lyricText = (structureLine?.displayText ?? trackingLine?.displayText ?? '').trim()
      const chordEvents = byLine.get(structureLineId) ?? byLine.get(trackingLineId) ?? []
      const chords: MusicianChordToken[] = chordEvents.map((ev) => {
        if (ev.chord.status !== 'ok') unsupportedCount += 1
        const anchor = chordsById.get(ev.chordId)?.anchor
        const startOffset = anchor && anchor.kind === 'lyric_range' ? anchor.startOffset : null
        const endOffset = anchor && anchor.kind === 'lyric_range' ? anchor.endOffset : null
        return {
          chordId: ev.chordId,
          rendered: ev.rendered,
          startOffset,
          endOffset,
          unsupported: ev.chord.status !== 'ok'
        }
      })
      const instrumentalOnly = lyricText.length === 0 && chords.length > 0
      if (instrumentalOnly && !options.showInstrumentalRows) continue
      if (options.contentMode === 'chords' && chords.length === 0 && !instrumentalOnly && !summary)
        continue
      if (
        options.contentMode === 'lyrics' &&
        lyricText.length === 0 &&
        !instrumentalOnly &&
        !summary
      )
        continue
      rows.push({
        lineId: structureLineId,
        occurrenceId,
        sectionLabel: label,
        lyricText,
        chords,
        kind,
        instrumentalOnly,
        ...(summary ? { performanceSummary: summary } : {})
      })
      summary = ''
    }
  }

  pushOccurrence(trackingSlide.occurrenceId, 'current')
  for (const occId of walkLookAheadOccurrenceIds(
    doc,
    trackingSlide.occurrenceId,
    options.lookAheadOccurrences
  )) {
    pushOccurrence(occId, 'lookahead')
  }

  if (
    options.showAdaptiveSuggestion &&
    input.suggestedSlideId &&
    input.suggestedSlideId !== input.liveSlideId
  ) {
    const suggestionSlide = doc.slidesById[input.suggestedSlideId]
    const alreadyShown =
      suggestionSlide &&
      (suggestionSlide.occurrenceId === trackingSlide.occurrenceId ||
        rows.some((r) => r.occurrenceId === suggestionSlide.occurrenceId))
    if (suggestionSlide && !alreadyShown) {
      pushOccurrence(suggestionSlide.occurrenceId, 'suggestion')
    }
  }

  if (rows.length === 0) {
    if (input.structure.chords.length === 0) {
      return { status: 'empty' }
    }
    return {
      status: 'degraded',
      reason: 'No chord rows for the current Live position',
      value: { rows: [], contentMode: options.contentMode, banner: 'No chords on this section' }
    }
  }

  const banner = unsupportedCount > 0 ? `${unsupportedCount} unsupported chord token(s)` : null

  const value: MusicianChordViewModel = {
    rows,
    contentMode: options.contentMode,
    banner
  }

  if (unsupportedCount > 0) {
    return {
      status: 'degraded',
      value,
      reason: banner ?? 'Unsupported chords'
    }
  }
  return { status: 'live', value }
}
