import type { TranscriptionHypothesis } from '../../shared/transcription'
import type { StabilizedTranscriptSnapshot } from '../../shared/transcriptStabilization'
import { parseTranscriptRetentionMode } from '../../shared/serviceTranscript'
import { nowServiceUs } from '../serviceEvents/serviceClock'
import { getOpenRun } from '../../db/repositories/serviceEventRepository'
import {
  appendCommittedSegment,
  getLatestSegment,
  openOrGetTranscriptSession
} from '../../db/repositories/transcriptRepository'
import { getAppSettings } from '../store'
import { getTranscriptionHost } from './transcriptionHost'

/**
 * Persist committed transcript deltas only. Never stores provisional tails.
 * No-ops when retention is OFF or there is no open ACTIVE service run.
 */
export async function persistStabilizedRevision(input: {
  hypothesis: TranscriptionHypothesis
  snapshot: StabilizedTranscriptSnapshot
}): Promise<void> {
  const retention = parseTranscriptRetentionMode(getAppSettings().transcriptRetentionMode)
  if (retention === 'OFF') return
  if (!input.snapshot.revision) return

  const run = await getOpenRun()
  if (!run || run.status !== 'ACTIVE') return

  const status = getTranscriptionHost().getStatus()
  const session = await openOrGetTranscriptSession({
    serviceRunId: run.id,
    providerId: status.backendId || 'live-asr',
    modelId: status.modelId || 'unknown',
    backendId: status.backendId || 'unknown',
    language: null,
    policyId: input.snapshot.policyId,
    retentionMode: retention
  })
  if (!session) return

  const { previousCommitted, committedText } = input.snapshot.revision
  let text: string
  let supersedesSegmentId: string | null = null

  if (committedText.startsWith(previousCommitted)) {
    text = committedText.slice(previousCommitted.length)
  } else {
    // Committed rewrite/shrink: supersede tip with full committed text; prior IDs remain.
    text = committedText
    const tip = await getLatestSegment(session.id)
    supersedesSegmentId = tip?.id ?? null
  }
  if (!text.trim()) return

  const serviceUs = nowServiceUs()

  await appendCommittedSegment({
    sessionId: session.id,
    serviceRunId: run.id,
    text,
    startServiceUs: serviceUs,
    endServiceUs: serviceUs,
    hypothesisWindowStartMs: input.hypothesis.windowStartMs,
    hypothesisWindowEndMs: input.hypothesis.windowEndMs,
    language: null,
    confidence: null,
    supersedesSegmentId
  })
}
