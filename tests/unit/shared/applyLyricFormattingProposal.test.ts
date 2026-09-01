import {
  applyLyricFormattingProposal,
  buildSourceDocumentFromSongEditor,
  documentFromStructure,
  sourceSpanIdForLine
} from '../../../src/shared/songModel'
import {
  LYRIC_FORMATTING_SCHEMA_VERSION,
  LYRIC_FORMATTING_TASK_VERSION
} from '../../../src/shared/structuredGeneration/tasks/lyricFormatting'
import { buildSourceDocument } from '../../../src/shared/structuredGeneration/sourceSpans'
import { newSongModelId } from '../../../src/shared/songModel/ids'
import type { PersistedSongStructure } from '../../../src/shared/songModel/types'

function buildTwoLineStructure(): PersistedSongStructure {
  const versionId = newSongModelId()
  const arrangementId = newSongModelId()
  const definitionId = newSongModelId()
  const lineA = newSongModelId()
  const lineB = newSongModelId()
  const occurrenceId = newSongModelId()
  return {
    version: {
      id: versionId,
      songId: 'song-1',
      createdAt: new Date(),
      meta: {
        originalKey: null,
        defaultKey: null,
        tempoBpm: null,
        timeSignature: null,
        label: null
      },
      projectedLyrics: null,
      projectedVerseArrangement: null
    },
    definitions: [
      {
        id: definitionId,
        songVersionId: versionId,
        type: 'verse',
        label: 'Verse 1',
        contentHash: 'hash',
        ordinal: 0,
        orderedLineIds: [lineA, lineB]
      }
    ],
    lines: [
      {
        id: lineA,
        definitionId,
        ordinal: 0,
        displayText: 'Line one',
        matchingText: 'line one'
      },
      {
        id: lineB,
        definitionId,
        ordinal: 1,
        displayText: 'Line two',
        matchingText: 'line two'
      }
    ],
    arrangements: [
      {
        id: arrangementId,
        songVersionId: versionId,
        name: 'Default',
        isDefault: true,
        orderedOccurrenceIds: [occurrenceId]
      }
    ],
    occurrences: [
      {
        id: occurrenceId,
        arrangementId,
        definitionId,
        position: 0,
        parseIndex: 0,
        label: 'Verse 1'
      }
    ],
    chords: []
  }
}

describe('applyLyricFormattingProposal (VRS-211)', () => {
  it('maps validated proposals into canonical structure without rewriting text', () => {
    const structure = buildTwoLineStructure()
    const doc = documentFromStructure({
      songId: 'song-1',
      title: 'Test',
      artist: null,
      composer: null,
      isFavorite: false,
      tags: [],
      structure
    })
    const source = buildSourceDocumentFromSongEditor(doc)
    const lineIds = structure.lines.map((line) => sourceSpanIdForLine(line.id))
    const result = applyLyricFormattingProposal(structure, source, {
      schemaVersion: LYRIC_FORMATTING_SCHEMA_VERSION,
      sourceHash: source.hash,
      taskVersion: LYRIC_FORMATTING_TASK_VERSION,
      sections: [
        {
          proposedType: 'verse',
          sourceSpanIds: lineIds,
          slides: [{ sourceSpanIds: lineIds }]
        }
      ],
      warnings: []
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.structure.lines.map((line) => line.displayText)).toEqual(['Line one', 'Line two'])
  })

  it('creates multiple occurrences when spans are partitioned across sections', () => {
    const structure = buildTwoLineStructure()
    const lineC = newSongModelId()
    const lineD = newSongModelId()
    structure.lines.push(
      {
        id: lineC,
        definitionId: structure.definitions[0]!.id,
        ordinal: 2,
        displayText: 'Line three',
        matchingText: 'line three'
      },
      {
        id: lineD,
        definitionId: structure.definitions[0]!.id,
        ordinal: 3,
        displayText: 'Line four',
        matchingText: 'line four'
      }
    )
    structure.definitions[0]!.orderedLineIds.push(lineC, lineD)
    const doc = documentFromStructure({
      songId: 'song-1',
      title: 'Test',
      artist: null,
      composer: null,
      isFavorite: false,
      tags: [],
      structure
    })
    const source = buildSourceDocumentFromSongEditor(doc)
    const ids = structure.lines.map((line) => sourceSpanIdForLine(line.id))
    const result = applyLyricFormattingProposal(structure, source, {
      schemaVersion: LYRIC_FORMATTING_SCHEMA_VERSION,
      sourceHash: source.hash,
      taskVersion: LYRIC_FORMATTING_TASK_VERSION,
      sections: [
        {
          proposedType: 'verse',
          sourceSpanIds: ids.slice(0, 2),
          slides: [{ sourceSpanIds: ids.slice(0, 2) }]
        },
        {
          proposedType: 'chorus',
          sourceSpanIds: ids.slice(2, 4),
          slides: [{ sourceSpanIds: ids.slice(2, 4) }]
        }
      ],
      warnings: []
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.structure.occurrences).toHaveLength(2)
    expect(result.structure.definitions).toHaveLength(2)
  })

  it('rejects stale proposals', () => {
    const structure = buildTwoLineStructure()
    const source = buildSourceDocument([
      { id: 'line:a', text: 'Hello\n' },
      { id: 'line:b', text: 'World' }
    ])
    const result = applyLyricFormattingProposal(structure, source, {
      schemaVersion: LYRIC_FORMATTING_SCHEMA_VERSION,
      sourceHash: 'stale-hash',
      taskVersion: LYRIC_FORMATTING_TASK_VERSION,
      sections: [
        {
          proposedType: 'verse',
          sourceSpanIds: ['line:a', 'line:b'],
          slides: [{ sourceSpanIds: ['line:a', 'line:b'] }]
        }
      ],
      warnings: []
    })
    expect(result.ok).toBe(false)
  })
})
