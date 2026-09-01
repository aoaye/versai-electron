/**
 * Sync cache of Stage chord selector inputs (VRS-183).
 * Populated from lyric-tracking snapshots + song structure loads; read by
 * syncOutputPayloads (sync path — no await).
 */

import type { LyricTrackingDocument } from '../../../shared/lyricTracking/types'
import type { PersistedSongStructure } from '../../../shared/songModel'
import type { LyricTrackingSessionSnapshot } from '../../../shared/lyricTracking/coordinator'

export type StageChordContextCache = {
  lyricTracking: LyricTrackingDocument | null
  songStructure: PersistedSongStructure | null
  suggestedSlideId: string | null
  itemDisplayKey: string | null
  songId: string | null
}

let cache: StageChordContextCache = {
  lyricTracking: null,
  songStructure: null,
  suggestedSlideId: null,
  itemDisplayKey: null,
  songId: null
}

const listeners = new Set<() => void>()

export function getStageChordContextCache(): StageChordContextCache {
  return cache
}

export function subscribeStageChordContextCache(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function notify(): void {
  for (const listener of listeners) listener()
}

export function setStageChordSongStructure(
  structure: PersistedSongStructure | null,
  songId: string | null = null
): void {
  cache = {
    ...cache,
    songStructure: structure,
    songId: songId ?? cache.songId
  }
  notify()
}

export function setStageChordItemDisplayKey(key: string | null): void {
  if (cache.itemDisplayKey === key) return
  cache = { ...cache, itemDisplayKey: key }
  notify()
}

function slideMapFingerprint(doc: LyricTrackingDocument | null | undefined): string {
  if (!doc) return ''
  return doc.slides.map((s) => `${s.slideId}:${s.occurrenceId}:${s.lineIds.join(',')}`).join('|')
}

/** Apply a coordinator snapshot into the Stage chord cache. */
export function applyLyricTrackingSnapshotToStageChordCache(
  snapshot: LyricTrackingSessionSnapshot
): void {
  const alt = snapshot.followSuggestions.find((s) => s.kind === 'alternative')
  const suggestedSlideId = alt?.slideId ?? null
  const nextSongId = snapshot.songId

  // undefined document = unchanged (ASR thrift); null = cleared; object = replace.
  const nextDoc =
    snapshot.health === 'OFF'
      ? null
      : snapshot.document === undefined
        ? cache.lyricTracking
        : snapshot.document

  const clearedStructure =
    snapshot.health === 'OFF'
      ? null
      : nextSongId && cache.songId && nextSongId !== cache.songId
        ? null
        : cache.songStructure

  const prevFp = slideMapFingerprint(cache.lyricTracking)
  const nextFp = slideMapFingerprint(nextDoc)
  const docChanged =
    snapshot.health === 'OFF' ||
    nextDoc !== cache.lyricTracking ||
    prevFp !== nextFp ||
    nextSongId !== cache.songId
  const suggestedChanged = suggestedSlideId !== cache.suggestedSlideId
  const structureChanged = clearedStructure !== cache.songStructure

  cache = {
    lyricTracking: nextDoc,
    songStructure: clearedStructure,
    suggestedSlideId,
    itemDisplayKey: snapshot.health === 'OFF' ? null : cache.itemDisplayKey,
    songId: nextSongId
  }

  if (docChanged || suggestedChanged || structureChanged) {
    notify()
  }
}

export function clearStageChordContextCache(): void {
  cache = {
    lyricTracking: null,
    songStructure: null,
    suggestedSlideId: null,
    itemDisplayKey: null,
    songId: null
  }
  notify()
}
