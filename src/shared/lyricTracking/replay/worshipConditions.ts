/**
 * Worship-audio condition classes for VRS-318 field calibration.
 * Parallel to tracker scenarioClass — do not expand LYRIC_FOLLOWING_SCENARIO_CLASSES.
 */

export const LYRIC_WORSHIP_CONDITIONS = [
  'choir_vocals',
  'room_reverberation',
  'congregation_bleed',
  'instrumental_passage',
  'repeat',
  'ad_lib',
  'tempo_or_key_change',
  'mid_song_start',
  'full_service_resource'
] as const

export type LyricWorshipCondition = (typeof LYRIC_WORSHIP_CONDITIONS)[number]
