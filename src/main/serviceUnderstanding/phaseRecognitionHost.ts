import type { ServiceEvent } from '../../shared/serviceEvents'
import type { StabilizedTranscriptSnapshot } from '../../shared/transcriptStabilization'
import { parseTranscriptRetentionMode } from '../../shared/serviceTranscript'
import {
  createServicePhaseRecognizer,
  scoreFactualEvent,
  scoreTranscriptSegment,
  PHASE_RECOGNIZER_CONFIG_VERSION,
  PHASE_RECOGNIZER_FEATURE_ID,
  PHASE_RECOGNIZER_TASK_ID,
  PHASE_RECOGNIZER_VERSION,
  type ServicePhasePolicy,
  type ServicePhaseRecognizer,
  type ServicePhaseRecognizerApplyResult,
  type ServicePhaseSnapshot
} from '../../shared/serviceUnderstanding/phase'
import type {
  FactualServiceEventType,
  ReplayServiceEvent
} from '../../shared/serviceUnderstanding/replay/types'
import { FACTUAL_SERVICE_EVENT_TYPES } from '../../shared/serviceUnderstanding/replay/types'
import * as serviceEventRepository from '../../db/repositories/serviceEventRepository'
import * as transcriptRepository from '../../db/repositories/transcriptRepository'
import { nowServiceUs } from '../../db/serviceClock'
import { getAppSettings } from '../store'
import { getMainWindow } from '../windowManager'

interface PhaseRecognitionHostState {
  serviceRunId: string | null
  recognizer: ServicePhaseRecognizer
  analysisRunId: string | null
  lastPersistedEventId: string | null
  lastCommittedText: string
}

export interface PhaseRecognitionHostSnapshot {
  serviceRunId: string | null
  analysisRunId: string | null
  lastPersistedEventId: string | null
  phase: ServicePhaseSnapshot
}

let state: PhaseRecognitionHostState | null = null
let persistChain: Promise<void> = Promise.resolve()
let policyOverrides: Partial<ServicePhasePolicy> | undefined

function isFactualEventType(eventType: string): eventType is FactualServiceEventType {
  return (FACTUAL_SERVICE_EVENT_TYPES as readonly string[]).includes(eventType)
}

function toReplayServiceEvent(event: ServiceEvent): ReplayServiceEvent | null {
  if (event.dataLevel !== 'FACTUAL') return null
  if (!isFactualEventType(event.eventType)) return null
  return {
    serviceUs: Math.floor(event.startMs * 1000),
    id: event.id,
    eventType: event.eventType,
    dataLevel: 'FACTUAL',
    source: event.source,
    payload: event.payload
  }
}

function ensureState(serviceRunId: string): PhaseRecognitionHostState {
  if (!state || state.serviceRunId !== serviceRunId) {
    if (state?.analysisRunId) {
      // Prior session was not stopped cleanly — best-effort cancel.
      void transcriptRepository
        .completeAnalysisRun(state.analysisRunId, 'CANCELLED', 'session_replaced')
        .catch(() => undefined)
    }
    state = {
      serviceRunId,
      recognizer: createServicePhaseRecognizer(policyOverrides),
      analysisRunId: null,
      lastPersistedEventId: null,
      lastCommittedText: ''
    }
  }
  return state
}

function retentionAllowsPersist(): boolean {
  const mode = parseTranscriptRetentionMode(getAppSettings().transcriptRetentionMode)
  return mode === 'SESSION_ONLY' || mode === 'SAVE_LOCAL'
}

function broadcastPhaseSnapshot(snapshot: ServicePhaseSnapshot): void {
  const main = getMainWindow()
  if (main && !main.isDestroyed() && typeof main.webContents?.send === 'function') {
    main.webContents.send('serviceUnderstanding:phaseSnapshot', snapshot)
  }
}

function enqueuePersist(work: () => Promise<void>): void {
  persistChain = persistChain.then(work).catch(() => undefined)
}

async function persistTransition(
  serviceRunId: string,
  result: ServicePhaseRecognizerApplyResult
): Promise<void> {
  if (!retentionAllowsPersist()) return

  try {
    if (!state || state.serviceRunId !== serviceRunId) return

    if (!state.analysisRunId) {
      const analysis = await transcriptRepository.startAnalysisRun({
        serviceRunId,
        featureId: PHASE_RECOGNIZER_FEATURE_ID,
        taskId: PHASE_RECOGNIZER_TASK_ID,
        configVersion: PHASE_RECOGNIZER_CONFIG_VERSION,
        modelVersion: PHASE_RECOGNIZER_VERSION,
        schemaVersion: '1',
        sourceHashes: {}
      })
      if (!state || state.serviceRunId !== serviceRunId) {
        await transcriptRepository
          .completeAnalysisRun(analysis.id, 'CANCELLED', 'session_replaced')
          .catch(() => undefined)
        return
      }
      state.analysisRunId = analysis.id
    }

    const interpretation = result.interpretation
    const transition = result.transition
    const supersedesEventId = state.lastPersistedEventId
    const stored = await serviceEventRepository.append(serviceRunId, {
      eventType: 'SERVICE_PHASE_CHANGED',
      dataLevel: 'INTERPRETED',
      source: 'SYSTEM',
      confidence: interpretation.confidence,
      startMs: Math.floor(interpretation.serviceUs / 1000),
      supersedesEventId,
      payload: {
        payloadVersion: 1,
        phase: interpretation.phase,
        previousPhase: transition?.from ?? null,
        confidence: interpretation.confidence,
        evidenceIds: interpretation.evidenceIds,
        analysisRunId: state.analysisRunId,
        recognizerVersion: interpretation.recognizerVersion,
        configVersion: interpretation.configVersion,
        transitionReason: interpretation.transitionReason,
        supersedesEventId
      }
    })
    if (state && state.serviceRunId === serviceRunId) {
      state.lastPersistedEventId = stored.id
    }
  } catch {
    // Persistence must never stop in-memory recognition or block Live.
  }
}

function handleApplyResult(serviceRunId: string, result: ServicePhaseRecognizerApplyResult): void {
  broadcastPhaseSnapshot(result.snapshot)
  if (result.transition !== null) {
    enqueuePersist(() => persistTransition(serviceRunId, result))
  }
}

export function feedPhaseRecognitionFactual(events: readonly ServiceEvent[]): void {
  for (const event of events) {
    if (event.dataLevel !== 'FACTUAL') continue
    const replay = toReplayServiceEvent(event)
    if (!replay) continue

    const session = ensureState(event.serviceRunId)
    const signals = scoreFactualEvent(replay)
    if (signals.length === 0) {
      // Still advance clock awareness via empty ingest only when scorer produced nothing —
      // skip no-op types that yield no signals (OUTPUT_MODE_CHANGED, OPERATOR_ACTION, …).
      continue
    }
    const result = session.recognizer.ingestSignals(replay.serviceUs, signals)
    handleApplyResult(event.serviceRunId, result)
  }
}

export function feedPhaseRecognitionTranscript(snapshot: StabilizedTranscriptSnapshot): void {
  if (!snapshot.revision) return
  if (!state?.serviceRunId) return

  const serviceUs = nowServiceUs() ?? 0
  const previous = snapshot.revision.previousCommitted
  const committed = snapshot.revision.committedText
  const delta = committed.startsWith(previous) ? committed.slice(previous.length) : committed
  const text = delta.trim().length > 0 ? delta : committed
  if (!text.trim()) return

  state.lastCommittedText = committed
  const signals = scoreTranscriptSegment({
    id: `stabilized-rev:${serviceUs}`,
    startServiceUs: serviceUs,
    text
  })
  if (signals.length === 0) return

  const result = state.recognizer.ingestSignals(serviceUs, signals)
  handleApplyResult(state.serviceRunId, result)
}

/**
 * Drive SERVICE_ENDED → OTHER while the run is still ACTIVE so INTERPRETED
 * persistence can succeed before endRun flips status.
 */
export function preparePhaseRecognitionServiceEnding(runId: string, evidenceId?: string): void {
  if (!state || state.serviceRunId !== runId) return

  const serviceUs = nowServiceUs() ?? Math.max(0, state.recognizer.getSnapshot().serviceUs + 1_000)
  const signals = scoreFactualEvent({
    serviceUs,
    id: evidenceId ?? `service-ending:${runId}`,
    eventType: 'SERVICE_ENDED',
    dataLevel: 'FACTUAL',
    source: 'OPERATOR',
    payload: { payloadVersion: 1, reason: 'EXPLICIT' }
  })
  const result = state.recognizer.ingestSignals(serviceUs, signals)
  handleApplyResult(runId, result)
}

export function stopPhaseRecognition(reason = 'stopped', runId?: string): void {
  const current = state
  const serviceRunId = current?.serviceRunId ?? runId ?? null
  const analysisRunId = current?.analysisRunId ?? null
  state = null

  const status = /discard|cancel/i.test(reason) ? ('CANCELLED' as const) : ('COMPLETE' as const)
  enqueuePersist(async () => {
    try {
      if (analysisRunId) {
        await transcriptRepository.completeAnalysisRun(analysisRunId, status, reason)
      }
      // SESSION_ONLY may create analysis_runs with no transcript session; endRun only
      // purges when a session exists — clear orphan private analysis rows here.
      // Prefer explicit runId so purge still works after process restart (state null).
      if (
        serviceRunId &&
        parseTranscriptRetentionMode(getAppSettings().transcriptRetentionMode) === 'SESSION_ONLY'
      ) {
        await transcriptRepository.purgeTranscriptPrivateContent(serviceRunId)
      }
    } catch {
      // Fail-closed for callers: never throw from stop.
    }
  })
}

export function getPhaseRecognitionSnapshot(): PhaseRecognitionHostSnapshot | null {
  if (!state) return null
  return {
    serviceRunId: state.serviceRunId,
    analysisRunId: state.analysisRunId,
    lastPersistedEventId: state.lastPersistedEventId,
    phase: state.recognizer.getSnapshot()
  }
}

/** Await in-flight persist work (tests). */
export async function flushPhaseRecognitionPersists(): Promise<void> {
  await persistChain
}

export function setPhaseRecognitionHostForTests(
  next: {
    serviceRunId?: string | null
    recognizer?: ServicePhaseRecognizer
    analysisRunId?: string | null
    lastPersistedEventId?: string | null
    policy?: Partial<ServicePhasePolicy>
  } | null
): void {
  policyOverrides = next?.policy
  persistChain = Promise.resolve()
  if (next === null) {
    state = null
    policyOverrides = undefined
    return
  }
  if (next.serviceRunId) {
    state = {
      serviceRunId: next.serviceRunId,
      recognizer: next.recognizer ?? createServicePhaseRecognizer(next.policy ?? policyOverrides),
      analysisRunId: next.analysisRunId ?? null,
      lastPersistedEventId: next.lastPersistedEventId ?? null,
      lastCommittedText: ''
    }
  } else {
    state = null
  }
}
