import { desc, eq, isNull, sql } from 'drizzle-orm'
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { buildPersistedStructureFromLyrics } from '../shared/songModel/buildFromLyrics'
import type { PersistedSongStructure } from '../shared/songModel/types'
import { getDb } from './db'
import {
  chordEvents,
  lyricLines,
  settings,
  songArrangements,
  songSectionDefinitions,
  songSectionOccurrences,
  songVersions,
  songs
} from './schema'
import type * as schema from './schema'

export const SONG_CANONICAL_MIGRATION_KEY = 'song_canonical_migration:v1'
export const DEFAULT_SONG_CANONICAL_BATCH = 25

export type SongCanonicalMigrationStatus = 'pending' | 'in_progress' | 'complete'

export interface SongCanonicalMigrationProgress {
  status: SongCanonicalMigrationStatus
  lastSongId: string | null
  migratedCount: number
}

function readProgress(): SongCanonicalMigrationProgress {
  const db = getDb()
  const entry = db
    .select()
    .from(settings)
    .where(eq(settings.key, SONG_CANONICAL_MIGRATION_KEY))
    .get()
  if (!entry) {
    return { status: 'pending', lastSongId: null, migratedCount: 0 }
  }
  return JSON.parse(entry.value) as SongCanonicalMigrationProgress
}

function writeProgress(
  db: BetterSQLite3Database<typeof schema>,
  progress: SongCanonicalMigrationProgress
): void {
  db.insert(settings)
    .values({ key: SONG_CANONICAL_MIGRATION_KEY, value: JSON.stringify(progress) })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value: JSON.stringify(progress) }
    })
    .run()
}

export function insertPersistedSongStructure(
  tx: BetterSQLite3Database<typeof schema>,
  structure: PersistedSongStructure,
  options: {
    dualWriteLyrics?: string | null
    dualWriteArrangement?: string | null
    updateSongTimestamps?: boolean
  } = {}
): void {
  const { version, definitions, lines, arrangements, occurrences } = structure

  tx.insert(songVersions)
    .values({
      id: version.id,
      songId: version.songId,
      label: version.meta.label,
      lyricReview: structure.lyricReview ?? null,
      projectionSlideGroups: structure.projectionSlideGroups ?? null,
      originalKey: version.meta.originalKey,
      defaultKey: version.meta.defaultKey,
      tempoBpm: version.meta.tempoBpm,
      timeSignature: version.meta.timeSignature,
      projectedLyrics:
        options.dualWriteLyrics !== undefined ? options.dualWriteLyrics : version.projectedLyrics,
      projectedVerseArrangement:
        options.dualWriteArrangement !== undefined
          ? options.dualWriteArrangement
          : version.projectedVerseArrangement,
      createdAt: version.createdAt
    })
    .onConflictDoNothing()
    .run()

  for (const def of definitions) {
    tx.insert(songSectionDefinitions)
      .values({
        id: def.id,
        songVersionId: def.songVersionId,
        type: def.type,
        label: def.label,
        contentHash: def.contentHash,
        ordinal: def.ordinal
      })
      .onConflictDoNothing()
      .run()
  }

  for (const line of lines) {
    tx.insert(lyricLines)
      .values({
        id: line.id,
        definitionId: line.definitionId,
        ordinal: line.ordinal,
        displayText: line.displayText,
        matchingText: line.matchingText
      })
      .onConflictDoNothing()
      .run()
  }

  for (const arrangement of arrangements) {
    tx.insert(songArrangements)
      .values({
        id: arrangement.id,
        songVersionId: arrangement.songVersionId,
        name: arrangement.name,
        isDefault: arrangement.isDefault,
        performance: arrangement.performance
      })
      .onConflictDoNothing()
      .run()
  }

  for (const occ of occurrences) {
    tx.insert(songSectionOccurrences)
      .values({
        id: occ.id,
        arrangementId: occ.arrangementId,
        definitionId: occ.definitionId,
        position: occ.position,
        parseIndex: occ.parseIndex,
        label: occ.label,
        performance: occ.performance
      })
      .onConflictDoNothing()
      .run()
  }

  for (const chord of structure.chords) {
    tx.insert(chordEvents)
      .values({
        id: chord.id,
        lineId: chord.lineId,
        anchorKind: chord.anchor.kind,
        startOffset: chord.anchor.kind === 'lyric_range' ? chord.anchor.startOffset : null,
        endOffset: chord.anchor.kind === 'lyric_range' ? chord.anchor.endOffset : null,
        boundaryPosition: chord.anchor.kind === 'line_boundary' ? chord.anchor.position : null,
        beat: chord.anchor.kind === 'beat' ? chord.anchor.beat : null,
        measure: chord.anchor.kind === 'beat' ? (chord.anchor.measure ?? null) : null,
        sourceToken: chord.chord.sourceToken,
        status: chord.chord.status,
        rootPc: chord.chord.status === 'ok' ? chord.chord.root : null,
        accidental: chord.chord.accidental,
        quality: chord.chord.quality,
        extensionsJson: JSON.stringify(chord.chord.extensions),
        bassRootPc: chord.chord.bass?.root ?? null,
        bassAccidental: chord.chord.bass?.accidental ?? null,
        warning: chord.chord.warning ?? null
      })
      .onConflictDoNothing()
      .run()
  }

  const patch: {
    latestVersionId: string
    lyrics?: string | null
    verseArrangement?: string | null
    updatedAt?: Date
  } = {
    latestVersionId: version.id
  }
  if (options.dualWriteLyrics !== undefined) patch.lyrics = options.dualWriteLyrics
  if (options.dualWriteArrangement !== undefined) {
    patch.verseArrangement = options.dualWriteArrangement
  }
  if (options.updateSongTimestamps) patch.updatedAt = new Date()

  tx.update(songs).set(patch).where(eq(songs.id, version.songId)).run()
}

/**
 * Idempotent flat → versioned backfill. Preserves songs.lyrics / verseArrangement bytes.
 */
export function migrateSongsCanonicalBatch(batchSize = DEFAULT_SONG_CANONICAL_BATCH): {
  migrated: number
  complete: boolean
} {
  const db = getDb()
  const progress = readProgress()
  if (progress.status === 'complete') {
    return { migrated: 0, complete: true }
  }

  const pending = db
    .select({
      id: songs.id,
      lyrics: songs.lyrics,
      verseArrangement: songs.verseArrangement
    })
    .from(songs)
    .where(isNull(songs.latestVersionId))
    .orderBy(songs.id)
    .limit(batchSize)
    .all()

  if (pending.length === 0) {
    writeProgress(db, {
      status: 'complete',
      lastSongId: progress.lastSongId,
      migratedCount: progress.migratedCount
    })
    return { migrated: 0, complete: true }
  }

  let migrated = 0
  let lastSongId = progress.lastSongId

  db.transaction((tx) => {
    writeProgress(tx, {
      status: 'in_progress',
      lastSongId: progress.lastSongId,
      migratedCount: progress.migratedCount
    })

    for (const song of pending) {
      const existing = tx
        .select({ id: songVersions.id })
        .from(songVersions)
        .where(eq(songVersions.songId, song.id))
        .orderBy(desc(songVersions.createdAt))
        .limit(1)
        .get()
      if (existing) {
        tx.update(songs).set({ latestVersionId: existing.id }).where(eq(songs.id, song.id)).run()
      } else {
        const structure = buildPersistedStructureFromLyrics({
          songId: song.id,
          lyrics: song.lyrics,
          verseArrangement: song.verseArrangement
        })
        insertPersistedSongStructure(tx, structure, {
          dualWriteLyrics: song.lyrics,
          dualWriteArrangement: song.verseArrangement
        })
      }
      migrated += 1
      lastSongId = song.id
    }

    writeProgress(tx, {
      status: 'in_progress',
      lastSongId,
      migratedCount: progress.migratedCount + migrated
    })
  })

  const remaining = db
    .select({ c: sql<number>`count(*)` })
    .from(songs)
    .where(isNull(songs.latestVersionId))
    .get()?.c

  if (!remaining) {
    writeProgress(db, {
      status: 'complete',
      lastSongId,
      migratedCount: progress.migratedCount + migrated
    })
    return { migrated, complete: true }
  }

  return { migrated, complete: false }
}

export function ensureSongsCanonicalMigrated(): void {
  let guard = 0
  while (guard < 10_000) {
    const result = migrateSongsCanonicalBatch()
    if (result.complete) return
    guard += 1
  }
  throw new Error('song canonical migration did not complete within batch budget')
}

export function getSongCanonicalMigrationProgress(): SongCanonicalMigrationProgress {
  return readProgress()
}
