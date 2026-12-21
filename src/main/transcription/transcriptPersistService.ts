import type { TranscriptionHypothesis } from '../../shared/transcription'
import type { StabilizedTranscriptSnapshot } from '../../shared/transcriptStabilization'
import { assertServiceTimeUs } from '../../shared/serviceClockMapping'
import { getServiceClockSnapshot, nowServiceUs } from '../serviceEvents/serviceClock'
import { getOpenRun } from '../../db/repositories/serviceEventRepository'
import {
  appendCommittedSegment,
  getLatestSegment,
  openOrGetTranscriptSession
} from '../../db/repositories/transcriptRepository'
import { getEffectiveTranscriptRetentionMode } from './sessionRetentionOverride'
import { getTranscriptionHost } from './transcriptionHost'

/**
 * Persist committed transcript deltas only. Never stores provisional tails.
 * No-ops when retention is OFF or there is no open ACTIVE service run.
 */
export function prepareStabilizedRevision(input: {
  hypothesis: TranscriptionHypothesis
  snapshot: StabilizedTranscriptSnapshot
}): () => Promise<void> {
  const revision = input.snapshot.revision
  if (!revision) return async () => {}

  const clock = getServiceClockSnapshot()
  const initialRetention = getEffectiveTranscriptRetentionMode(clock.runId)
  if (initialRetention === 'OFF') return async () => {}
  const atReceipt = clock.serviceUs
  const epochAtReceipt = performance.timeOrigin + performance.now()
  const status = getTranscriptionHost().getStatus()
  const language = status.spokenLanguage?.mode === 'fixed' ? status.spokenLanguage.language : null
  return async () => {
    const run = await getOpenRun()
    if (!run || run.status !== 'ACTIVE' || (clock.runId && clock.runId !== run.id)) return
    const retention = getEffectiveTranscriptRetentionMode(run.id)
    if (retention === 'OFF') return
    const session = await openOrGetTranscriptSession({
      serviceRunId: run.id,
      providerId: input.hypothesis.backendId || status.backendId || 'live-asr',
      modelId: status.modelId || 'unknown',
      backendId: status.backendId || 'unknown',
      language,
      policyId: input.snapshot.policyId,
      retentionMode: retention
    })
    if (!session) return

    const { previousCommitted, committedText } = revision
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

    const toServiceUs = (capturedMs: number | undefined): ReturnType<typeof nowServiceUs> => {
      if (capturedMs === undefined || atReceipt === null || clock.runId !== run.id) return atReceipt
      return assertServiceTimeUs(
        Math.max(0, Math.round(atReceipt + (capturedMs - epochAtReceipt) * 1000))
      )
    }

    await appendCommittedSegment({
      sessionId: session.id,
      serviceRunId: run.id,
      text,
      startServiceUs: toServiceUs(input.hypothesis.capturedStartMs),
      endServiceUs: toServiceUs(input.hypothesis.capturedEndMs),
      hypothesisWindowStartMs: input.hypothesis.windowStartMs,
      hypothesisWindowEndMs: input.hypothesis.windowEndMs,
      language,
      confidence: null,
      supersedesSegmentId
    })
  }
}

export function persistStabilizedRevision(
  input: Parameters<typeof prepareStabilizedRevision>[0]
): Promise<void> {
  return prepareStabilizedRevision(input)()
}
