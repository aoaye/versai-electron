import { ARRANGEMENT_CODE } from '../lyrics/parseLyricsIntoSections'
import { normalizeLyricMatchingText } from '../lyricTracking/normalizeLyricLine'
import { hashStringFnv1a } from '../textMeasurement/generatedPageHash'
import type { SongSectionType } from '../types'
import { parseChordSymbol } from './chordParse'
import { prepareLyricDraft, attachLyricPages } from './prepareLyrics'
import { applyBulkLyricsToStructure } from './applyBulkLyrics'
import { newSongModelId } from './ids'
import type {
  ApplySongEditorCommandResult,
  ChordAnchorConflict,
  SongEditConflict,
  SongEditorCommand,
  SongEditorDocument
} from './editorTypes'
import type {
  ChordEventRecord,
  LyricLineRecord,
  PersistedSongStructure,
  SongSectionDefinitionRecord,
  SongSectionOccurrenceRecord
} from './types'

function cloneDoc(doc: SongEditorDocument): SongEditorDocument {
  return structuredClone(doc)
}

function contentHash(type: SongSectionType, content: string): string {
  return hashStringFnv1a(`${type}\0${normalizeLyricMatchingText(content)}`)
}

function linesForDefinition(
  structure: PersistedSongStructure,
  definitionId: string
): LyricLineRecord[] {
  return structure.lines
    .filter((l) => l.definitionId === definitionId)
    .sort((a, b) => a.ordinal - b.ordinal)
}

function refreshDefinitionHash(structure: PersistedSongStructure, definitionId: string): void {
  const def = structure.definitions.find((d) => d.id === definitionId)
  if (!def) return
  const text = linesForDefinition(structure, definitionId)
    .map((l) => l.displayText)
    .join('\n')
  def.contentHash = contentHash(def.type, text)
  def.orderedLineIds = linesForDefinition(structure, definitionId).map((l) => l.id)
}

/** Derive tip projection strings from structure (structure is source of truth). */
export function projectFlatFromStructure(structure: PersistedSongStructure): {
  projectedLyrics: string | null
  projectedVerseArrangement: string | null
} {
  const arrangement =
    structure.arrangements.find((a) => a.isDefault) ?? structure.arrangements[0] ?? null
  const ordered =
    arrangement?.orderedOccurrenceIds
      .map((id) => structure.occurrences.find((o) => o.id === id))
      .filter((o): o is SongSectionOccurrenceRecord => Boolean(o)) ??
    [...structure.occurrences].sort((a, b) => a.position - b.position)

  if (ordered.length === 0) {
    return { projectedLyrics: null, projectedVerseArrangement: null }
  }

  const chunks: string[] = []
  const arrangementCodes: string[] = []
  for (const occ of ordered) {
    const def = structure.definitions.find((d) => d.id === occ.definitionId)
    if (!def) continue
    const marker = `[${def.type}]`
    const text = linesForDefinition(structure, def.id)
      .map((l) => l.displayText)
      .join('\n')
    chunks.push(`${marker}\n${text}`.trimEnd())
    if (occ.label) {
      arrangementCodes.push(`${ARRANGEMENT_CODE[def.type]}${arrangementCodes.length + 1}`)
    }
  }

  return {
    projectedLyrics: chunks.join('\n\n').trim() || null,
    projectedVerseArrangement: arrangementCodes.length > 0 ? arrangementCodes.join(' ') : null
  }
}

function syncProjections(doc: SongEditorDocument): SongEditorDocument {
  const projected = projectFlatFromStructure(doc.structure)
  doc.projectedLyrics = projected.projectedLyrics
  doc.projectedVerseArrangement = projected.projectedVerseArrangement
  doc.structure.version.projectedLyrics = projected.projectedLyrics
  doc.structure.version.projectedVerseArrangement = projected.projectedVerseArrangement
  return doc
}

function remapAnchorsOnLineReplace(
  chords: ChordEventRecord[],
  lineId: string,
  oldText: string,
  newText: string,
  resolveConflicts: 'remove' | 'block'
): { chords: ChordEventRecord[]; conflicts: ChordAnchorConflict[] } {
  const conflicts: ChordAnchorConflict[] = []
  const next: ChordEventRecord[] = []
  for (const chord of chords) {
    if (chord.lineId !== lineId || chord.anchor.kind !== 'lyric_range') {
      next.push(chord)
      continue
    }
    const { startOffset, endOffset } = chord.anchor
    // Emptying a line always orphans lyric-range anchors (including zero-width).
    if (newText.length === 0 && oldText.length > 0) {
      if (resolveConflicts === 'block') {
        conflicts.push({
          kind: 'chord_anchor_conflict',
          chordId: chord.id,
          reason: 'Line text was cleared while chords remain anchored'
        })
        next.push(chord)
      }
      continue
    }

    // Apply common-prefix insert/delete delta first so end anchors survive suffix edits.
    let nextStart = startOffset
    let nextEnd = endOffset
    if (newText !== oldText) {
      let prefix = 0
      const minLen = Math.min(oldText.length, newText.length)
      while (prefix < minLen && oldText[prefix] === newText[prefix]) prefix += 1
      const delta = newText.length - oldText.length
      if (delta !== 0 && prefix <= startOffset) {
        nextStart = Math.max(0, startOffset + delta)
        nextEnd = Math.max(nextStart, endOffset + delta)
      }
    }
    nextStart = Math.min(nextStart, newText.length)
    nextEnd = Math.min(Math.max(nextEnd, nextStart), newText.length)

    if (nextStart > newText.length || nextEnd > newText.length) {
      if (resolveConflicts === 'block') {
        conflicts.push({
          kind: 'chord_anchor_conflict',
          chordId: chord.id,
          reason: `Anchor [${startOffset},${endOffset}] exceeds new line length ${newText.length}`
        })
        next.push(chord)
      }
      continue
    }

    const oldSlice = oldText.slice(startOffset, Math.max(endOffset, startOffset))
    if (oldSlice && !newText.includes(oldSlice) && startOffset !== endOffset) {
      if (resolveConflicts === 'block') {
        conflicts.push({
          kind: 'chord_anchor_conflict',
          chordId: chord.id,
          reason: 'Anchored text was deleted'
        })
        next.push(chord)
      }
      continue
    }

    next.push({
      ...chord,
      anchor: {
        kind: 'lyric_range',
        startOffset: nextStart,
        endOffset: nextEnd
      }
    })
  }
  return { chords: next, conflicts }
}

export function applySongEditorCommand(
  doc: SongEditorDocument,
  command: SongEditorCommand
): ApplySongEditorCommandResult {
  const next = cloneDoc(doc)
  const conflicts: SongEditConflict[] = []
  const structure = next.structure

  switch (command.type) {
    case 'set_title':
      next.title = command.title
      break
    case 'set_artist':
      next.artist = command.artist
      break
    case 'set_composer':
      next.composer = command.composer
      break
    case 'set_tags':
      next.tags = [...command.tags]
      break
    case 'set_favorite':
      next.isFavorite = command.isFavorite
      break
    case 'set_performance_annotations': {
      const records =
        command.target === 'arrangement' ? structure.arrangements : structure.occurrences
      const record = records.find((item) => item.id === command.id)
      if (record) {
        const performance = Object.fromEntries(
          Object.entries(command.performance).filter(([, value]) => value !== undefined)
        )
        record.performance = Object.keys(performance).length > 0 ? performance : undefined
      }
      break
    }
    case 'set_original_key':
      structure.version.meta.originalKey = command.originalKey
      break
    case 'set_default_key':
      structure.version.meta.defaultKey = command.defaultKey
      break
    case 'set_tempo_bpm':
      structure.version.meta.tempoBpm = command.tempoBpm
      break
    case 'set_time_signature':
      structure.version.meta.timeSignature = command.timeSignature
      break
    case 'insert_chord': {
      const parsed = parseChordSymbol(command.sourceToken)
      structure.chords.push({
        id: command.chordId ?? newSongModelId(),
        lineId: command.lineId,
        anchor: command.anchor,
        chord: parsed
      })
      break
    }
    case 'update_chord_token': {
      const chord = structure.chords.find((c) => c.id === command.chordId)
      if (chord) chord.chord = parseChordSymbol(command.sourceToken)
      break
    }
    case 'delete_chord':
      structure.chords = structure.chords.filter((c) => c.id !== command.chordId)
      break
    case 'move_chord_anchor':
    case 'set_chord_anchor_kind': {
      const chord = structure.chords.find((c) => c.id === command.chordId)
      if (chord) {
        chord.anchor = command.anchor
        if (command.type === 'move_chord_anchor' && command.lineId) {
          chord.lineId = command.lineId
        }
      }
      break
    }
    case 'replace_line_text': {
      const line = structure.lines.find((l) => l.id === command.lineId)
      if (!line) break
      const oldText = line.displayText
      line.displayText = command.displayText
      line.matchingText = normalizeLyricMatchingText(command.displayText)
      const remapped = remapAnchorsOnLineReplace(
        structure.chords,
        line.id,
        oldText,
        command.displayText,
        command.resolveConflicts ?? 'remove'
      )
      structure.chords = remapped.chords
      conflicts.push(...remapped.conflicts)
      refreshDefinitionHash(structure, line.definitionId)
      break
    }
    case 'insert_line': {
      const def = structure.definitions.find((d) => d.id === command.definitionId)
      if (!def) break
      const siblings = linesForDefinition(structure, def.id)
      const after =
        command.afterOrdinal !== undefined
          ? command.afterOrdinal
          : siblings.length > 0
            ? siblings[siblings.length - 1]!.ordinal
            : -1
      for (const line of structure.lines) {
        if (line.definitionId === def.id && line.ordinal > after) line.ordinal += 1
      }
      const lineId = newSongModelId()
      structure.lines.push({
        id: lineId,
        definitionId: def.id,
        ordinal: after + 1,
        displayText: command.displayText ?? '',
        matchingText: normalizeLyricMatchingText(command.displayText ?? '')
      })
      refreshDefinitionHash(structure, def.id)
      break
    }
    case 'delete_line': {
      const line = structure.lines.find((l) => l.id === command.lineId)
      if (!line) break
      const definitionId = line.definitionId
      structure.chords = structure.chords.filter((c) => c.lineId !== line.id)
      structure.lines = structure.lines.filter((l) => l.id !== line.id)
      linesForDefinition(structure, definitionId).forEach((l, i) => {
        l.ordinal = i
      })
      refreshDefinitionHash(structure, definitionId)
      break
    }
    case 'insert_section': {
      const definitionId = newSongModelId()
      const arrangement =
        structure.arrangements.find((a) => a.isDefault) ?? structure.arrangements[0]
      if (!arrangement) break
      const content = command.content ?? ''
      const contentLines = content.length > 0 ? content.split('\n') : ['']
      const orderedLineIds: string[] = []
      contentLines.forEach((displayText, ordinal) => {
        const lineId = newSongModelId()
        orderedLineIds.push(lineId)
        structure.lines.push({
          id: lineId,
          definitionId,
          ordinal,
          displayText,
          matchingText: normalizeLyricMatchingText(displayText)
        })
      })
      const typeCounts = structure.definitions.filter((d) => d.type === command.sectionType).length
      const label =
        command.label ??
        `${command.sectionType.charAt(0).toUpperCase()}${command.sectionType.slice(1)} ${typeCounts + 1}`
      const definition: SongSectionDefinitionRecord = {
        id: definitionId,
        songVersionId: structure.version.id,
        type: command.sectionType,
        label,
        contentHash: contentHash(command.sectionType, content),
        ordinal: structure.definitions.length,
        orderedLineIds
      }
      structure.definitions.push(definition)
      const occurrenceId = newSongModelId()
      let position = structure.occurrences.length
      if (command.afterOccurrenceId) {
        const after = structure.occurrences.find((o) => o.id === command.afterOccurrenceId)
        if (after) position = after.position + 1
      }
      for (const occ of structure.occurrences) {
        if (occ.position >= position) occ.position += 1
      }
      structure.occurrences.push({
        id: occurrenceId,
        arrangementId: arrangement.id,
        definitionId,
        position,
        parseIndex: structure.occurrences.length,
        label
      })
      arrangement.orderedOccurrenceIds = structure.occurrences
        .slice()
        .sort((a, b) => a.position - b.position)
        .map((o) => o.id)
      break
    }
    case 'set_section_type': {
      const def = structure.definitions.find((d) => d.id === command.definitionId)
      if (!def) break
      def.type = command.sectionType
      if (command.label !== undefined) def.label = command.label
      refreshDefinitionHash(structure, def.id)
      break
    }
    case 'rename_section': {
      const occ = structure.occurrences.find((o) => o.id === command.occurrenceId)
      if (!occ) break
      occ.label = command.label
      break
    }
    case 'reorder_occurrence': {
      const occ = structure.occurrences.find((o) => o.id === command.occurrenceId)
      if (!occ) break
      const sorted = structure.occurrences.slice().sort((a, b) => a.position - b.position)
      const from = sorted.findIndex((o) => o.id === command.occurrenceId)
      if (from < 0) break
      const [moved] = sorted.splice(from, 1)
      const to = Math.max(0, Math.min(command.toPosition, sorted.length))
      sorted.splice(to, 0, moved!)
      sorted.forEach((o, i) => {
        o.position = i
      })
      const arrangement =
        structure.arrangements.find((a) => a.isDefault) ?? structure.arrangements[0]
      if (arrangement) {
        arrangement.orderedOccurrenceIds = sorted.map((o) => o.id)
      }
      break
    }
    case 'apply_lyric_structure': {
      if (command.title !== undefined) next.title = command.title
      next.structure = structuredClone(command.structure)
      next.structure.version = { ...doc.structure.version, ...command.structure.version }
      break
    }
    case 'apply_bulk_lyrics': {
      const existingLines = new Set(structure.lines.map((line) => line.displayText.trim()))
      const draft = prepareLyricDraft(
        command.lyrics,
        '',
        false,
        command.preferredLines,
        true,
        existingLines
      )
      if (
        !draft.pages.length &&
        command.lyrics.trim() &&
        (structure.lines.some((line) => line.displayText.trim()) ||
          command.lyrics
            .split(/\r?\n/)
            .some(
              (row) => row.trim() && !/^\[(verse|chorus|bridge|tag|outro)\]$/i.test(row.trim())
            ))
      ) {
        throw Error('Add lyrics under the section headings before applying.')
      }
      const applied = applyBulkLyricsToStructure(
        structure,
        draft.lyrics,
        command.resolveConflicts ?? 'block'
      )
      next.structure = applied.conflicts.length
        ? applied.structure
        : attachLyricPages(applied.structure, draft.pages, structure)
      conflicts.push(...applied.conflicts)
      break
    }
    case 'apply_projection_slide_groups': {
      next.structure = {
        ...structure,
        projectionSlideGroups: command.projectionSlideGroups
      }
      break
    }
    default:
      break
  }

  syncProjections(next)
  return { doc: next, conflicts }
}
