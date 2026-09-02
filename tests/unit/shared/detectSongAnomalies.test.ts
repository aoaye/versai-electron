import { detectSongAnomalies } from '../../../src/shared/songModel/detectSongAnomalies'
import { detectVersionCandidates } from '../../../src/shared/songModel/detectVersionCandidates'
import { buildVersionCandidateLibraryEntry } from '../../../src/shared/songModel/detectVersionCandidates'
import { newSongModelId } from '../../../src/shared/songModel/ids'
import type { PersistedSongStructure } from '../../../src/shared/songModel/types'

function baseStructure(overrides?: Partial<PersistedSongStructure>): PersistedSongStructure {
  const versionId = newSongModelId()
  const arrangementId = newSongModelId()
  const definitionId = newSongModelId()
  const lineId = newSongModelId()
  const occurrenceId = newSongModelId()
  return {
    version: {
      id: versionId,
      songId: 'song-a',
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
        contentHash: 'hash-a',
        ordinal: 0,
        orderedLineIds: [lineId]
      }
    ],
    lines: [
      {
        id: lineId,
        definitionId,
        ordinal: 0,
        displayText: 'Hello world',
        matchingText: 'hello world'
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
    chords: [],
    ...overrides
  }
}

describe('detectSongAnomalies (VRS-213)', () => {
  it('flags unusually long lines deterministically', () => {
    const lineId = newSongModelId()
    const structure = baseStructure()
    structure.lines[0]!.displayText = 'x'.repeat(130)
    structure.lines[0]!.id = lineId
    const result = detectSongAnomalies(structure, 'song-a')
    expect(result.anomalies.some((entry) => entry.code === 'long_line')).toBe(true)
  })

  it('flags duplicate section content under different types', () => {
    const versionId = newSongModelId()
    const defA = newSongModelId()
    const defB = newSongModelId()
    const lineA = newSongModelId()
    const lineB = newSongModelId()
    const structure = baseStructure({
      definitions: [
        {
          id: defA,
          songVersionId: versionId,
          type: 'verse',
          label: 'Verse',
          contentHash: 'same-hash',
          ordinal: 0,
          orderedLineIds: [lineA]
        },
        {
          id: defB,
          songVersionId: versionId,
          type: 'chorus',
          label: 'Chorus',
          contentHash: 'same-hash',
          ordinal: 1,
          orderedLineIds: [lineB]
        }
      ],
      lines: [
        {
          id: lineA,
          definitionId: defA,
          ordinal: 0,
          displayText: 'Shared text',
          matchingText: 'shared text'
        },
        {
          id: lineB,
          definitionId: defB,
          ordinal: 0,
          displayText: 'Shared text',
          matchingText: 'shared text'
        }
      ]
    })
    const result = detectSongAnomalies(structure, 'song-a')
    expect(result.anomalies.some((entry) => entry.code === 'duplicate_section')).toBe(true)
  })

  it('detects cross-song duplicate candidates', () => {
    const structure = baseStructure()
    const other = baseStructure()
    other.version.songId = 'song-b'
    const library = [
      buildVersionCandidateLibraryEntry('song-b', 'Other Song', other, other.version.id)
    ]
    const suggestions = detectVersionCandidates(structure, 'song-a', library)
    expect(suggestions.some((entry) => entry.kind === 'review_as_duplicate')).toBe(true)
  })
})
