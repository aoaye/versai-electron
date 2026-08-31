import { z } from 'zod'
import type { LyricTrackerSnapshot } from '../tracker/types'
import { LYRIC_TRACKER_POLICY_VERSION } from '../tracker/types'

export type LyricTrackingHealth = 'OFF' | 'STARTING' | 'ACTIVE' | 'DEGRADED' | 'ERROR'

export interface LyricTrackingLiveSongContext {
  serviceRunId: string
  itemId: string
  songId: string
  title?: string
  lyrics: string
  sourceRevision?: string
  songUpdatedAt?: string | number | Date | null
  /** Confirmed Live slide at bind time (VRS-167 take/song-switch seed). */
  initialSlideId?: string
}

export interface LyricTrackingSessionSnapshot {
  health: LyricTrackingHealth
  serviceRunId: string | null
  itemId: string | null
  songId: string | null
  sourceRevision: string | null
  tracker: LyricTrackerSnapshot | null
  lastError: string | null
  policyVersion: typeof LYRIC_TRACKER_POLICY_VERSION
  updatedAtMs: number
}

export interface InterpretedLyricTrackerEvent {
  eventType: 'LYRIC_TRACKER_STATE_CHANGED' | 'SONG_POSITION_INFERRED'
  serviceRunId: string
  confidence: number
  policyVersion: number
  sourceEventIds: string[]
  occurrenceId: string | null
  slideId: string | null
  lineId: string | null
  mode: string
  itemId: string | null
  songId: string | null
}

export const lyricTrackingLiveSongContextSchema = z.object({
  serviceRunId: z.string().min(1),
  itemId: z.string().min(1),
  songId: z.string().min(1),
  title: z.string().optional(),
  lyrics: z.string(),
  sourceRevision: z.string().optional(),
  songUpdatedAt: z.union([z.string(), z.number(), z.date()]).nullable().optional(),
  initialSlideId: z.string().min(1).optional()
})

export function emptyLyricTrackingSessionSnapshot(updatedAtMs = 0): LyricTrackingSessionSnapshot {
  return {
    health: 'OFF',
    serviceRunId: null,
    itemId: null,
    songId: null,
    sourceRevision: null,
    tracker: null,
    lastError: null,
    policyVersion: LYRIC_TRACKER_POLICY_VERSION,
    updatedAtMs
  }
}
