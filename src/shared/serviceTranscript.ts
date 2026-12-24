import { z } from 'zod'

/** Per-service transcript retention (VRS-218). Default OFF — fail-closed. */
export const TRANSCRIPT_RETENTION_MODES = ['OFF', 'SESSION_ONLY', 'SAVE_LOCAL'] as const
export type TranscriptRetentionMode = (typeof TRANSCRIPT_RETENTION_MODES)[number]

export const DEFAULT_TRANSCRIPT_RETENTION_MODE: TranscriptRetentionMode = 'OFF'

export const transcriptRetentionModeSchema = z.enum(TRANSCRIPT_RETENTION_MODES)

export type TranscriptSessionStatus = 'OPEN' | 'CLOSED' | 'PURGED'

export interface TranscriptSession {
  id: string
  serviceRunId: string
  providerId: string
  modelId: string
  backendId: string
  language: string | null
  policyId: string
  retentionMode: TranscriptRetentionMode
  status: TranscriptSessionStatus
  startedAt: Date
  endedAt: Date | null
  createdAt: Date
}

export interface TranscriptSegment {
  id: string
  sessionId: string
  serviceRunId: string
  sequence: number
  text: string
  /** Optional archive display text. Raw exports and evidence always use text. */
  cleanedText?: string | null
  contentHash: string
  startServiceUs: number | null
  endServiceUs: number | null
  hypothesisWindowStartMs: number | null
  hypothesisWindowEndMs: number | null
  language: string | null
  confidence: number | null
  supersedesSegmentId: string | null
  createdAt: Date
}

export type AnalysisRunStatus = 'RUNNING' | 'COMPLETE' | 'SUPERSEDED' | 'FAILED' | 'CANCELLED'

export interface AnalysisRun {
  id: string
  serviceRunId: string
  sessionId: string | null
  featureId: string
  taskId: string
  modelVersion: string | null
  runtimeVersion: string | null
  promptVersion: string | null
  schemaVersion: string | null
  configVersion: string | null
  inputSegmentSequenceStart: number | null
  inputSegmentSequenceEnd: number | null
  sourceHashesJson: string
  status: AnalysisRunStatus
  failureReason: string | null
  startedAt: Date
  endedAt: Date | null
  createdAt: Date
}

export const appendTranscriptCorrectionInputSchema = z.object({
  sessionId: z.string().min(1),
  text: z.string().min(1),
  supersedesSegmentId: z.string().min(1),
  language: z.string().nullable().optional(),
  confidence: z.number().min(0).max(1).nullable().optional()
})

export type AppendTranscriptCorrectionInput = z.infer<typeof appendTranscriptCorrectionInputSchema>

export const startAnalysisRunInputSchema = z.object({
  serviceRunId: z.string().min(1),
  sessionId: z.string().min(1).nullable().optional(),
  featureId: z.string().min(1),
  taskId: z.string().min(1),
  modelVersion: z.string().nullable().optional(),
  runtimeVersion: z.string().nullable().optional(),
  promptVersion: z.string().nullable().optional(),
  schemaVersion: z.string().nullable().optional(),
  configVersion: z.string().nullable().optional(),
  inputSegmentSequenceStart: z.number().int().nonnegative().nullable().optional(),
  inputSegmentSequenceEnd: z.number().int().nonnegative().nullable().optional(),
  sourceHashes: z.record(z.string(), z.string()).default({})
})

export type StartAnalysisRunInput = z.infer<typeof startAnalysisRunInputSchema>

export function parseTranscriptRetentionMode(raw: unknown): TranscriptRetentionMode {
  const parsed = transcriptRetentionModeSchema.safeParse(raw)
  return parsed.success ? parsed.data : DEFAULT_TRANSCRIPT_RETENTION_MODE
}

export interface TranscriptSessionExport {
  session: TranscriptSession
  segments: TranscriptSegment[]
  analysisRuns: AnalysisRun[]
}

export interface TranscriptPruneResult {
  sessionsPurged: number
  segmentsDeleted: number
  analysisDeleted: number
}

export interface TranscriptDeleteResult {
  segmentsDeleted: number
  analysisDeleted: number
  /** Service-understanding rows removed for the same run (timeline/plan/topics/facts/notes). */
  derivedVersionsDeleted: number
  /** VRS-276: diarization runs / turns / clusters cascade removed for the same service run. */
  diarizationRunsDeleted?: number
  diarizationTurnsDeleted?: number
  diarizationClustersDeleted?: number
}

/** Default SAVE_LOCAL age prune (days). 0 disables. */
export const DEFAULT_TRANSCRIPT_RETENTION_DAYS = 30
