/**
 * Post-service diarization run contracts (VRS-276).
 *
 * Immutable analysis-run + anonymous cluster/turn evidence pinned to a recorded
 * service run. Consumed by:
 *   - `diarizationRepository` (persistence + versioning)
 *   - `speakerDiarizationHost` + adapters (production `manual_baseline`)
 *   - operator IPC (`speakerDiarization:*`)
 *   - Review UI (VRS-278) — reads only.
 *
 * Contracts here **must never** include speaker identity, person handles,
 * enrollment metadata, or biometric embeddings. Clusters are anonymous labels
 * (`unknown` in the production adapter). Real identity is scoped to VRS-277+
 * and lives outside this module by design.
 */

import { z } from 'zod'
import type { DiarizationProfileId } from './diarizationProfile'

export const SPEAKER_DIARIZE_FEATURE_ID = 'speaker-perception' as const
export const SPEAKER_DIARIZE_TASK_ID = 'speaker.diarize' as const
/** Pinned default diarization config profile. Bumps invalidate reruns. */
export const SPEAKER_DIARIZE_CONFIG_VERSION = 'diarization-manual-baseline-v1' as const

export const DIARIZATION_RUN_STATUSES = [
  'RUNNING',
  'COMPLETE',
  'CANCELLED',
  'FAILED',
  'SUPERSEDED'
] as const
export type DiarizationRunStatus = (typeof DIARIZATION_RUN_STATUSES)[number]

export const DIARIZATION_VERSION_STATUSES = ['CURRENT', 'SUPERSEDED'] as const
export type DiarizationVersionStatus = (typeof DIARIZATION_VERSION_STATUSES)[number]

/**
 * Where a turn came from. `auto` = adapter output. `reviewer` = VRS-278 edit.
 * The adapter itself must never write `reviewer` — the review UI does.
 */
export const DIARIZATION_TURN_SOURCES = ['auto', 'reviewer'] as const
export type DiarizationTurnSource = (typeof DIARIZATION_TURN_SOURCES)[number]

/**
 * Frozen anonymous label used by the production manual_baseline adapter.
 * Reviewer clusters may add labels like `speaker_a` (still anonymous) but
 * never person-identifying strings. Enforced by the diarization repository.
 */
export const DIARIZATION_UNKNOWN_CLUSTER_LABEL = 'unknown' as const

/**
 * Immutable diarization run row. Mirrors `analysis_runs` in intent — pins
 * feature/task/profile + config version and the analysisRunId that persisted
 * the provenance envelope. `CURRENT` version rows survive; `SUPERSEDED`
 * remain in place so reviewer refs from prior versions stay resolvable.
 */
export interface DiarizationRun {
  readonly id: string
  readonly serviceRunId: string
  readonly recordingId: string
  readonly version: number
  readonly status: DiarizationRunStatus
  readonly versionStatus: DiarizationVersionStatus
  readonly profileId: DiarizationProfileId
  readonly featureId: typeof SPEAKER_DIARIZE_FEATURE_ID
  readonly taskId: typeof SPEAKER_DIARIZE_TASK_ID
  readonly configVersion: string
  /** Present when the analysis-run envelope was recorded (SESSION_ONLY / SAVE_LOCAL). */
  readonly analysisRunId: string | null
  /** Content hashes pinning transcript / recording input. */
  readonly sourceHashes: Record<string, string>
  readonly failureReason: string | null
  readonly startedAt: Date
  readonly endedAt: Date | null
  readonly createdAt: Date
}

/**
 * Anonymous speaker cluster. Never identity. `label` stays anonymous
 * (`unknown` for the manual_baseline adapter). `sourceTurnCount` is a rollup
 * of turns pointing at this cluster within the same run.
 */
export interface SpeakerCluster {
  readonly id: string
  readonly diarizationRunId: string
  readonly label: typeof DIARIZATION_UNKNOWN_CLUSTER_LABEL | string
  /** Always true for the manual_baseline adapter. */
  readonly anonymous: true
  readonly sourceTurnCount: number
  readonly createdAt: Date
}

/**
 * A single anonymous diarization turn. Timing is service-clock microseconds.
 * `speakerClusterId === null` means the turn is explicit "unknown speaker /
 * unclustered". `overlap` = adapter/reviewer marked the turn as overlapping
 * another speaker. `gapAfterUs` = silence/music span until the next turn
 * (null when the turn is the last in the run).
 */
export interface SpeakerTurn {
  readonly id: string
  readonly diarizationRunId: string
  readonly serviceRunId: string
  readonly recordingId: string
  readonly speakerClusterId: string | null
  readonly source: DiarizationTurnSource
  readonly stale: boolean
  readonly transcriptSegmentIds: string[]
  readonly startServiceUs: number | null
  readonly endServiceUs: number | null
  readonly overlap: boolean
  readonly gapAfterUs: number | null
  /** Adapter-declared confidence; production manual_baseline emits `null`. */
  readonly confidence: number | null
  readonly notes: string | null
  readonly createdAt: Date
}

export interface DiarizationRunSummary {
  readonly diarizationRunId: string
  readonly serviceRunId: string
  readonly recordingId: string
  readonly version: number
  readonly status: DiarizationRunStatus
  readonly versionStatus: DiarizationVersionStatus
  readonly clusterCount: number
  readonly turnCount: number
  readonly reviewerTurnCount: number
  readonly staleTurnCount: number
  readonly createdAt: Date
}

/**
 * Adapter-side anonymous cluster (no id yet — repo assigns one).
 * `anonymous` is a runtime witness that reviewer/analytics UIs can pin on.
 */
export interface DiarizationAdapterClusterInput {
  readonly label: typeof DIARIZATION_UNKNOWN_CLUSTER_LABEL | string
  readonly anonymous: true
  readonly sourceTurnCount: number
}

/**
 * Adapter-side turn output. `speakerClusterIndex` refers to a position in the
 * `clusters` array in the same output (repo maps index → cluster id). `null`
 * means "explicit unknown / unclustered" — the honest path for manual_baseline.
 */
export interface DiarizationAdapterTurnInput {
  readonly speakerClusterIndex: number | null
  readonly source: DiarizationTurnSource
  readonly transcriptSegmentIds: readonly string[]
  readonly startServiceUs: number | null
  readonly endServiceUs: number | null
  readonly overlap: boolean
  readonly gapAfterUs: number | null
  readonly confidence: number | null
  readonly notes: string | null
}

/**
 * Result of running the manual_baseline adapter on a retained recording +
 * transcript generation. Never contains identity or embeddings.
 */
export interface DiarizationAdapterOutput {
  readonly clusters: readonly DiarizationAdapterClusterInput[]
  readonly turns: readonly DiarizationAdapterTurnInput[]
  /** Optional short adapter notes (never operator-facing PII). */
  readonly notes?: string
}

// -------------------- Zod schemas --------------------

export const diarizationTurnSourceSchema = z.enum(DIARIZATION_TURN_SOURCES)
export const diarizationRunStatusSchema = z.enum(DIARIZATION_RUN_STATUSES)
export const diarizationVersionStatusSchema = z.enum(DIARIZATION_VERSION_STATUSES)

/**
 * Anonymous cluster label validator — refuses anything that looks like
 * a person identity. The repo re-runs this before every write.
 */
export const anonymousClusterLabelSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(
    /^(unknown|speaker_[a-z0-9_]+|cluster_[a-z0-9_]+)$/,
    'Cluster labels must be anonymous (unknown | speaker_* | cluster_*).'
  )

export const speakerClusterInputSchema = z
  .object({
    label: anonymousClusterLabelSchema,
    anonymous: z.literal(true),
    sourceTurnCount: z.number().int().nonnegative()
  })
  .strict()

export const speakerTurnInputSchema = z
  .object({
    speakerClusterIndex: z.number().int().nonnegative().nullable(),
    source: diarizationTurnSourceSchema,
    transcriptSegmentIds: z.array(z.string().min(1)),
    startServiceUs: z.number().int().nullable(),
    endServiceUs: z.number().int().nullable(),
    overlap: z.boolean(),
    gapAfterUs: z.number().int().nullable(),
    confidence: z.number().min(0).max(1).nullable(),
    notes: z.string().max(500).nullable()
  })
  .strict()

export const diarizationAdapterOutputSchema = z
  .object({
    clusters: z.array(speakerClusterInputSchema),
    turns: z.array(speakerTurnInputSchema),
    notes: z.string().max(500).optional()
  })
  .strict()

export type DiarizationAdapterOutputParsed = z.infer<typeof diarizationAdapterOutputSchema>

/**
 * Frozen set of columns forbidden anywhere in the diarization contracts and
 * schema (AC #2). The static invariant test asserts nothing in this module or
 * the DB schema names them.
 */
export const FORBIDDEN_IDENTITY_COLUMNS = [
  'person_id',
  'personId',
  'identity',
  'display_name',
  'displayName',
  'enrolled_speaker_id',
  'enrolledSpeakerId',
  'enrollment_id',
  'enrollmentId',
  'embedding',
  'embedding_vector',
  'embeddingVector',
  'voiceprint',
  'biometric'
  // `name` on its own is intentionally excluded — legitimate DOM/error/device
  // properties use it. The identity-flavoured forms `displayName` /
  // `display_name` are covered above.
] as const

/**
 * Anonymous label guard used by adapter/host/repo. Throws when handed anything
 * that looks like a person identity. Callers must catch and treat as adapter
 * misbehaviour (AC #2 defence in depth).
 */
export function assertAnonymousClusterLabel(label: string): void {
  const parsed = anonymousClusterLabelSchema.safeParse(label)
  if (!parsed.success) {
    throw new Error(
      `Cluster label "${label}" is not anonymous (must match /^(unknown|speaker_*|cluster_*)$/)`
    )
  }
}
