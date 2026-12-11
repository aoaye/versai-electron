import { z } from 'zod'
import type { LyricTrackerMode, LyricTrackerSnapshot } from '../tracker/types'
import { LYRIC_TRACKER_POLICY_VERSION } from '../tracker/types'
import type { LyricTrackingDocument } from '../types'
import type { PersistedSongStructure } from '../../songModel/types'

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
  /**
   * Final Live deck slides (post fit/pagination). When provided, the tracking
   * document is remapped so structural slide IDs match the operator deck.
   */
  slides?: Array<{
    id: string
    text?: string
    sourceSlideId?: string
    pageIndex?: number
    pageCount?: number
  }>
  /**
   * When present, tracking is projected from VRS-172 structure (stable chord line
   * ids / occurrence ids) instead of re-parsing flat lyrics (VRS-183).
   */
  structure?: PersistedSongStructure | null
}

/** Operator-facing suggestion row derived from the bound lyric document (VRS-168). */
export interface LyricFollowSuggestion {
  slideId: string
  occurrenceId: string
  sectionLabel: string
  occurrenceLabel: string
  linePreview: string
  score: number
  kind: 'current' | 'early' | 'alternative'
}

export interface LyricTrackingSessionSnapshot {
  health: LyricTrackingHealth
  serviceRunId: string | null
  itemId: string | null
  songId: string | null
  sourceRevision: string | null
  /**
   * Bound tracking document for Stage / follow UI.
   * - `null`: unbound / cleared
   * - omitted/`undefined` on a live snapshot: unchanged since last emit (avoid ASR IPC bloat)
   * - object: new or replaced document
   */
  document?: LyricTrackingDocument | null
  tracker: LyricTrackerSnapshot | null
  followSuggestions: LyricFollowSuggestion[]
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
  initialSlideId: z.string().min(1).optional(),
  slides: z
    .array(
      z
        .object({
          id: z.string().min(1),
          text: z.string().optional(),
          sourceSlideId: z.string().optional(),
          pageIndex: z.number().optional(),
          pageCount: z.number().optional()
        })
        .passthrough()
    )
    .optional(),
  structure: z.unknown().nullable().optional()
})

export const lyricManualAnchorSchema = z.object({
  slideId: z.string().min(1),
  sourceRevision: z.string().min(1).optional(),
  occurrenceId: z.string().min(1).optional(),
  lineId: z.string().min(1).optional()
})

export function emptyLyricTrackingSessionSnapshot(updatedAtMs = 0): LyricTrackingSessionSnapshot {
  return {
    health: 'OFF',
    serviceRunId: null,
    itemId: null,
    songId: null,
    sourceRevision: null,
    document: null,
    tracker: null,
    followSuggestions: [],
    lastError: null,
    policyVersion: LYRIC_TRACKER_POLICY_VERSION,
    updatedAtMs
  }
}

export function isConfidentTrackingMode(mode: LyricTrackerMode | null | undefined): boolean {
  return mode === 'TRACKING'
}

export function lyricFollowModeLabel(mode: LyricTrackerMode | null | undefined): string {
  switch (mode) {
    case 'TRACKING':
      return 'Tracking'
    case 'AD_LIB':
      return 'Ad lib'
    case 'INSTRUMENTAL':
      return 'Instrumental'
    case 'UNCERTAIN':
      return 'Uncertain'
    case 'REACQUIRING':
      return 'Reacquiring'
    case 'IDLE':
      return 'Idle'
    default:
      return 'Off'
  }
}
