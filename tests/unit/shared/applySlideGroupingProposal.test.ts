import {
  applySlideGroupingProposal,
  buildDefaultProjectionSlideGroups,
  buildProjectionSlidesFromStructure,
  buildSourceDocumentFromSongEditor,
  clearProjectionSlideGroups,
  documentFromStructure,
  evaluateSlideGroupingProposal,
  sourceSpanIdForLine
} from '../../../src/shared/songModel'
import {
  SLIDE_GROUPING_SCHEMA_VERSION,
  SLIDE_GROUPING_TASK_VERSION
} from '../../../src/shared/structuredGeneration/tasks/slideGrouping'
import { buildSourceDocument } from '../../../src/shared/structuredGeneration/sourceSpans'
import { createFakeTextMeasurer } from '../../../src/shared/textMeasurement'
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

describe('applySlideGroupingProposal (VRS-212)', () => {
  it('stores reviewed groups on structure without rewriting lyric text', () => {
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
    const result = applySlideGroupingProposal(structure, source, {
      schemaVersion: SLIDE_GROUPING_SCHEMA_VERSION,
      sourceHash: source.hash,
      taskVersion: SLIDE_GROUPING_TASK_VERSION,
      groups: [{ sourceSpanIds: lineIds }],
      warnings: []
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.structure.lines.map((line) => line.displayText)).toEqual(['Line one', 'Line two'])
    expect(result.structure.projectionSlideGroups).toEqual([{ sourceSpanIds: lineIds }])
  })

  it('rejects stale proposals', () => {
    const structure = buildTwoLineStructure()
    const source = buildSourceDocument([
      { id: 'line:a', text: 'Hello\n' },
      { id: 'line:b', text: 'World' }
    ])
    const result = applySlideGroupingProposal(structure, source, {
      schemaVersion: SLIDE_GROUPING_SCHEMA_VERSION,
      sourceHash: 'stale-hash',
      taskVersion: SLIDE_GROUPING_TASK_VERSION,
      groups: [{ sourceSpanIds: ['line:a', 'line:b'] }],
      warnings: []
    })
    expect(result.ok).toBe(false)
  })

  it('clears projection groups', () => {
    const structure = {
      ...buildTwoLineStructure(),
      projectionSlideGroups: [{ sourceSpanIds: ['line:1'] }]
    }
    const cleared = clearProjectionSlideGroups(structure)
    expect(cleared.projectionSlideGroups).toBeNull()
  })

  it('builds projection slides from stored groups', () => {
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
    const withGroups = {
      ...structure,
      projectionSlideGroups: [{ sourceSpanIds: [lineIds[0]!] }, { sourceSpanIds: [lineIds[1]!] }]
    }
    const slides = buildProjectionSlidesFromStructure(withGroups, 'preview')
    expect(slides).toEqual([
      { id: 'preview-1', text: 'Line one' },
      { id: 'preview-2', text: 'Line two' }
    ])
    expect(buildDefaultProjectionSlideGroups(source)).toHaveLength(2)
  })
})

describe('evaluateSlideGroupingProposal (VRS-212)', () => {
  it('accepts proposals that pass measured fit', async () => {
    const atoms = [
      { id: 'a1', text: 'Short\n' },
      { id: 'a2', text: 'Also short' }
    ]
    const source = buildSourceDocument(atoms)
    const measurer = createFakeTextMeasurer({ measureHeightPx: () => 10 })
    const result = await evaluateSlideGroupingProposal({
      source,
      proposal: {
        schemaVersion: SLIDE_GROUPING_SCHEMA_VERSION,
        sourceHash: source.hash,
        taskVersion: SLIDE_GROUPING_TASK_VERSION,
        groups: [{ sourceSpanIds: ['a1', 'a2'] }],
        warnings: []
      },
      measurer
    })
    expect(result.ok).toBe(true)
    expect(result.proposedFits).toBe(true)
    expect(result.proposedSlideCount).toBe(1)
    expect(result.baselineSlideCount).toBe(2)
  })

  it('rejects proposals that overflow measured fit', async () => {
    const atoms = [{ id: 'a1', text: 'A very long combined line that should overflow\n' }]
    const source = buildSourceDocument(atoms)
    const measurer = createFakeTextMeasurer({
      measureHeightPx: (_content, _region, boxPx) => boxPx.height + 100
    })
    const result = await evaluateSlideGroupingProposal({
      source,
      proposal: {
        schemaVersion: SLIDE_GROUPING_SCHEMA_VERSION,
        sourceHash: source.hash,
        taskVersion: SLIDE_GROUPING_TASK_VERSION,
        groups: [{ sourceSpanIds: ['a1'] }],
        warnings: []
      },
      measurer
    })
    expect(result.ok).toBe(false)
    expect(result.rejectReasons.length).toBeGreaterThan(0)
  })
})
