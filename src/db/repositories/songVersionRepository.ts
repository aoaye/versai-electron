import { asc, eq, inArray } from 'drizzle-orm'
import { getDb } from '../db'
import {
  chordEvents,
  lyricLines,
  songArrangements,
  songSectionDefinitions,
  songSectionOccurrences,
  songVersions
} from '../schema'
import type {
  ChordEventRecord,
  PersistedSongStructure,
  PitchClass,
  SongPerformanceAnnotations
} from '../../shared/songModel/types'
import type { SongSectionType } from '../../shared/types'

export async function loadPersistedSongStructure(
  versionId: string
): Promise<PersistedSongStructure | null> {
  const db = getDb()
  const version = await db.select().from(songVersions).where(eq(songVersions.id, versionId)).get()
  if (!version) return null

  const definitions = await db
    .select()
    .from(songSectionDefinitions)
    .where(eq(songSectionDefinitions.songVersionId, versionId))
    .orderBy(asc(songSectionDefinitions.ordinal))
    .all()

  const arrangements = await db
    .select()
    .from(songArrangements)
    .where(eq(songArrangements.songVersionId, versionId))
    .all()

  const lines: Array<{
    id: string
    definitionId: string
    ordinal: number
    displayText: string
    matchingText: string
  }> = []
  for (const def of definitions) {
    const defLines = await db
      .select()
      .from(lyricLines)
      .where(eq(lyricLines.definitionId, def.id))
      .orderBy(asc(lyricLines.ordinal))
      .all()
    lines.push(...defLines)
  }

  const occurrences: Array<{
    id: string
    arrangementId: string
    definitionId: string
    position: number
    parseIndex: number
    performance: SongPerformanceAnnotations | null
    label: string
  }> = []
  for (const arrangement of arrangements) {
    const occs = await db
      .select()
      .from(songSectionOccurrences)
      .where(eq(songSectionOccurrences.arrangementId, arrangement.id))
      .orderBy(asc(songSectionOccurrences.position))
      .all()
    occurrences.push(...occs)
  }

  return {
    lyricReview: version.lyricReview ?? null,
    projectionSlideGroups: version.projectionSlideGroups ?? null,
    version: {
      id: version.id,
      songId: version.songId,
      createdAt: version.createdAt,
      meta: {
        originalKey: version.originalKey,
        defaultKey: version.defaultKey,
        tempoBpm: version.tempoBpm,
        timeSignature: version.timeSignature,
        label: version.label
      },
      projectedLyrics: version.projectedLyrics,
      projectedVerseArrangement: version.projectedVerseArrangement
    },
    definitions: definitions.map((def) => ({
      id: def.id,
      songVersionId: def.songVersionId,
      type: def.type as SongSectionType,
      label: def.label,
      contentHash: def.contentHash,
      ordinal: def.ordinal,
      orderedLineIds: lines.filter((l) => l.definitionId === def.id).map((l) => l.id)
    })),
    lines: lines.map((line) => ({
      id: line.id,
      definitionId: line.definitionId,
      ordinal: line.ordinal,
      displayText: line.displayText,
      matchingText: line.matchingText
    })),
    arrangements: arrangements.map((a) => ({
      id: a.id,
      songVersionId: a.songVersionId,
      name: a.name,
      isDefault: a.isDefault,
      ...(a.performance ? { performance: a.performance } : {}),
      orderedOccurrenceIds: occurrences
        .filter((o) => o.arrangementId === a.id)
        .sort((x, y) => x.position - y.position)
        .map((o) => o.id)
    })),
    occurrences: occurrences.map((o) => ({
      id: o.id,
      arrangementId: o.arrangementId,
      definitionId: o.definitionId,
      position: o.position,
      parseIndex: o.parseIndex,
      label: o.label,
      ...(o.performance ? { performance: o.performance } : {})
    })),
    chords: await loadChordEventsForLines(lines.map((l) => l.id))
  }
}

async function loadChordEventsForLines(lineIds: string[]): Promise<ChordEventRecord[]> {
  if (lineIds.length === 0) return []
  const db = getDb()
  const rows = await db.select().from(chordEvents).where(inArray(chordEvents.lineId, lineIds)).all()

  return rows.map((row) => {
    const anchor =
      row.anchorKind === 'lyric_range'
        ? {
            kind: 'lyric_range' as const,
            startOffset: row.startOffset ?? 0,
            endOffset: row.endOffset ?? 0
          }
        : row.anchorKind === 'line_boundary'
          ? {
              kind: 'line_boundary' as const,
              position: (row.boundaryPosition === 'after' ? 'after' : 'before') as
                | 'before'
                | 'after'
            }
          : {
              kind: 'beat' as const,
              beat: row.beat ?? 0,
              measure: row.measure
            }

    return {
      id: row.id,
      lineId: row.lineId,
      anchor,
      chord: {
        root: (row.rootPc ?? 0) as PitchClass,
        accidental: (row.accidental as '#' | 'b' | null) ?? null,
        quality: row.quality ?? '',
        extensions: row.extensionsJson ? (JSON.parse(row.extensionsJson) as string[]) : [],
        bass:
          row.bassRootPc === null || row.bassRootPc === undefined
            ? null
            : {
                root: row.bassRootPc as PitchClass,
                accidental: (row.bassAccidental as '#' | 'b' | null) ?? null
              },
        sourceToken: row.sourceToken,
        status: row.status as 'ok' | 'unsupported' | 'ambiguous',
        warning: row.warning ?? undefined
      }
    }
  })
}
