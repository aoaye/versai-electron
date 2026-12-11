import type {
  LyricFollowSuggestion,
  LyricTrackingHealth,
  LyricTrackingSessionSnapshot
} from '../../../shared/lyricTracking/coordinator'
import {
  isConfidentTrackingMode,
  lyricFollowModeLabel
} from '../../../shared/lyricTracking/coordinator'
import type { LyricTrackerMode } from '../../../shared/lyricTracking/tracker/types'

export type LyricFollowConfidenceBand = 'high' | 'medium' | 'low' | 'none'

export interface LyricFollowViewModel {
  visible: boolean
  health: LyricTrackingHealth
  mode: LyricTrackerMode | null
  modeLabel: string
  statusMessage: string
  confidenceBand: LyricFollowConfidenceBand
  showCurrentHighlight: boolean
  current: LyricFollowSuggestion | null
  alternatives: LyricFollowSuggestion[]
  lastError: string | null
  source: 'evidence' | 'manual' | null
}

function confidenceBand(
  confidence: number,
  mode: LyricTrackerMode | null
): LyricFollowConfidenceBand {
  if (!isConfidentTrackingMode(mode)) return 'none'
  if (confidence >= 0.75) return 'high'
  if (confidence >= 0.45) return 'medium'
  if (confidence > 0) return 'low'
  return 'none'
}

function statusMessage(session: LyricTrackingSessionSnapshot): string {
  if (session.health === 'ERROR') {
    return session.lastError || 'Lyric tracking error'
  }
  if (session.health === 'DEGRADED') {
    return session.lastError || 'Tracking degraded'
  }
  if (session.health === 'STARTING') {
    return 'Starting lyric tracking…'
  }
  const mode = session.tracker?.mode ?? null
  switch (mode) {
    case 'TRACKING':
      return 'Following lyrics'
    case 'AD_LIB':
      return 'Ad lib — waiting for lyrics'
    case 'INSTRUMENTAL':
      return 'Instrumental — holding position'
    case 'UNCERTAIN':
      return 'Uncertain match'
    case 'REACQUIRING':
      return 'Reacquiring position'
    case 'IDLE':
      return 'Waiting for evidence'
    default:
      return 'Lyric tracking idle'
  }
}

/**
 * Pure adapter from VRS-167 session snapshot → Suggestions Only display model.
 * Never mutates Preview or Live.
 */
export function buildLyricFollowViewModel(
  session: LyricTrackingSessionSnapshot,
  options?: { suggestionsOnlyEnabled?: boolean }
): LyricFollowViewModel {
  const suggestionsOnlyEnabled = options?.suggestionsOnlyEnabled !== false
  const mode = session.tracker?.mode ?? null
  const showCurrentHighlight =
    session.health === 'ACTIVE' &&
    isConfidentTrackingMode(mode) &&
    Boolean(session.tracker?.slideId)

  const current = showCurrentHighlight
    ? (session.followSuggestions.find((s) => s.kind === 'current') ?? null)
    : null
  const early = showCurrentHighlight
    ? session.followSuggestions.find((s) => s.kind === 'early')
    : undefined
  const alternatives = session.followSuggestions
    .filter((s) =>
      s.kind === 'early' ? s === early : s.kind === 'alternative' && s.slideId !== early?.slideId
    )
    .slice(0, 3)

  const visible = suggestionsOnlyEnabled && session.health !== 'OFF' && Boolean(session.itemId)

  return {
    visible,
    health: session.health,
    mode,
    modeLabel: lyricFollowModeLabel(mode),
    statusMessage: statusMessage(session),
    confidenceBand: confidenceBand(session.tracker?.confidence ?? 0, mode),
    showCurrentHighlight,
    current,
    alternatives,
    lastError: session.lastError,
    source: session.tracker?.lastConfidentAnchor?.source ?? null
  }
}
