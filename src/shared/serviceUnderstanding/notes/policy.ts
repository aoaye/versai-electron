import { NOTES_CONFIG_VERSION, NOTES_FEATURE_ID, NOTES_TASK_ID } from './types'
import { SPOKEN_TEACHING_PHASES, type SpokenTeachingPhase } from '../topic/types'

export interface ServiceNotesPolicy {
  featureId: typeof NOTES_FEATURE_ID
  taskId: typeof NOTES_TASK_ID
  configVersion: string
  spokenTeachingPhases: readonly SpokenTeachingPhase[]
  /** Maximum chunk window duration in service µs. */
  maxChunkDurationUs: number
  /** Soft cap on claims emitted per CHUNK section. */
  maxClaimsPerChunk: number
  /** Max characters of tip text included in a pack snippet. */
  maxSnippetChars: number
  /**
   * When true, host may call VRS-210 note tasks (still retention-gated).
   * Default OFF — deterministic draft path is always available.
   */
  structuredNotesEnabled: boolean
}

export const DEFAULT_NOTES_POLICY: ServiceNotesPolicy = {
  featureId: NOTES_FEATURE_ID,
  taskId: NOTES_TASK_ID,
  configVersion: NOTES_CONFIG_VERSION,
  spokenTeachingPhases: SPOKEN_TEACHING_PHASES,
  /** 5 minutes */
  maxChunkDurationUs: 300_000_000,
  maxClaimsPerChunk: 12,
  maxSnippetChars: 240,
  structuredNotesEnabled: false
}

export function mergeNotesPolicy(overrides?: Partial<ServiceNotesPolicy>): ServiceNotesPolicy {
  return { ...DEFAULT_NOTES_POLICY, ...overrides }
}
