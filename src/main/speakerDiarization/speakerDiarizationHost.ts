/**
 * Post-service speaker diarization host (VRS-276).
 *
 * Mirrors `serviceFactsHost` — schedule / regenerate / cancel / flush entry
 * points. Chains diarization work sequentially so ends-of-service never
 * interleave, gates on local opt-in + finalized recording, and yields
 * to Live via `shouldYieldArchiveIngest`.
 */

import { VoiceSplitCoordinator } from './voiceSplitCoordinator'
import { app } from 'electron'
import { getAppSettings } from '../store'
import { resolveVerifiedSpeakerPack } from './speakerPack'
import { performance } from 'node:perf_hooks'
import path from 'node:path'
import fs from 'node:fs'
import { hashStringFnv1a } from '../../shared/textMeasurement/generatedPageHash'
import {
  SPEAKER_DIARIZE_CONFIG_VERSION,
  SPEAKER_DIARIZE_FEATURE_ID,
  SPEAKER_DIARIZE_TASK_ID,
  assertPostServiceOnly,
  type DiarizationAdapter,
  type DiarizationAdapterInput,
  type DiarizationAdapterOutput,
  type DiarizationRun,
  type DiarizationRunSummary,
  type DiarizationTranscriptSegmentInput,
  type SpeakerTurn
} from '../../shared/speakerDiarization'
import { shouldYieldArchiveIngest } from '../serviceArchive/liveWorkload'
import {
  assignTurnToCluster,
  attachAnalysisRunId,
  completeDiarizationRun,
  correctBoundary,
  getLatestDiarizationRun,
  listDiarizationRunsForService,
  listReviewerTurnsForCurrentRun,
  listTurnsForRun,
  listClustersForRun,
  mergeClusters as mergeClustersRepo,
  mergeTurns as mergeTurnsRepo,
  purgeDiarizationForRun,
  relabelCluster as relabelClusterRepo,
  splitClusterFromTurn as splitClusterFromTurnRepo,
  splitTurn as splitTurnRepo,
  startDiarizationRun,
  summarizeDiarizationRun,
  type AssignTurnToClusterInput,
  type CorrectBoundaryInput,
  type MergeClustersInput,
  type MergeTurnsInput,
  type RelabelClusterInput,
  type SplitClusterFromTurnInput,
  type SplitTurnInput
} from '../../db/repositories/diarizationRepository'
import * as serviceEventRepository from '../../db/repositories/serviceEventRepository'
import * as serviceTimelineRepository from '../../db/repositories/serviceTimelineRepository'
import * as transcriptRepository from '../../db/repositories/transcriptRepository'
import { getEffectiveTranscriptRetentionMode } from '../transcription/sessionRetentionOverride'
import { getRecordingsDir, readRecordingSidecarSync } from '../recording/recordingService'
import { toLocalFileUrl } from '../../shared/utils'
import {
  isRecordingAudioFileName,
  sidecarPathForRecording,
  type ServiceRecordingMetadata
} from '../../shared/serviceRecording'
import { purgeRunClusterCentroids } from './clusterCentroidStore'
import {
  SHERPA_DIARIZATION_CONFIG_VERSION,
  createSherpaSpeakerDiarizationAdapter
} from './sherpaSpeakerDiarizationAdapter'
import { extractActiveSongSpans, type WorshipTimeSpan } from './worshipSpanGuard'
import type { SegmentTiming } from '../../db/repositories/transcriptRepository'
export { closeOpenDiarizationRunsForInterruptedRuns } from '../../db/repositories/diarizationRepository'

const YIELD_MAX_WAIT_MS = 30_000
const YIELD_POLL_INTERVAL_MS = 250

let scheduleChain: Promise<void> = Promise.resolve()
const controllersByRun = new Map<string, AbortController>()

interface RunController extends AbortController {
  paused: boolean
}

function beginRunController(serviceRunId: string): RunController {
  const previous = controllersByRun.get(serviceRunId)
  previous?.abort()
  const controller = new AbortController() as RunController
  controller.paused = false
  controllersByRun.set(serviceRunId, controller)
  return controller
}

function clearRunController(serviceRunId: string, controller: AbortController): void {
  if (controllersByRun.get(serviceRunId) === controller) {
    controllersByRun.delete(serviceRunId)
  }
}

const readSidecarSync = readRecordingSidecarSync

/**
 * Locate a finalized recording sidecar for a service run. Retention gate
 * (`DIARIZATION_PRIVACY_POLICY.requiresRetainedRecordingOptIn`): the caller
 * must have explicitly opted into keeping the recording — we do not scan
 * unretained audio.
 */
export function findFinalizedRecordingForRun(
  serviceRunId: string
): ServiceRecordingMetadata | null {
  const dir = getRecordingsDir()
  if (!fs.existsSync(dir)) return null
  let latest: ServiceRecordingMetadata | null = null
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.json')) continue
    if (!fs.lstatSync(path.join(dir, name), { throwIfNoEntry: false })?.isFile()) continue
    const meta = readSidecarSync(path.join(dir, name))
    if (!meta) continue
    if (meta.serviceRunId !== serviceRunId) continue
    if (!meta.finalizedAt) continue
    if (!isRecordingAudioFileName(meta.fileName) || sidecarPathForRecording(meta.fileName) !== name)
      continue
    if (!fs.lstatSync(path.join(dir, meta.fileName), { throwIfNoEntry: false })?.isFile()) continue
    if (!latest || new Date(meta.finalizedAt) > new Date(latest.finalizedAt ?? 0)) {
      latest = meta
    }
  }
  return latest
}

/**
 * Wait until Live workloads are quiet, or the timeout elapses, or the run is
 * cancelled. Used by the adapter's `yieldIfBusy` and between adapter runs.
 */
async function waitUntilQuiet(controller: RunController): Promise<void> {
  if (!shouldYieldArchiveIngest()) {
    controller.paused = false
    return
  }
  controller.paused = true
  const started = performance.now()
  while (shouldYieldArchiveIngest()) {
    if (controller.signal.aborted) {
      controller.paused = false
      const err = new Error('Diarization run cancelled')
      err.name = 'AbortError'
      throw err
    }
    if (performance.now() - started >= YIELD_MAX_WAIT_MS) break
    await new Promise((resolve) => setTimeout(resolve, YIELD_POLL_INTERVAL_MS))
  }
  controller.paused = false
}

function tipTranscriptSegments(segments: readonly SegmentTiming[]): SegmentTiming[] {
  const superseded = new Set<string>()
  for (const segment of segments) {
    if (segment.supersedesSegmentId) superseded.add(segment.supersedesSegmentId)
  }
  return segments.filter((segment) => !superseded.has(segment.id))
}

function toAdapterSegments(
  segments: readonly SegmentTiming[]
): DiarizationTranscriptSegmentInput[] {
  return segments.map((s) => ({
    id: s.id,
    sequence: s.sequence,
    text: '',
    contentHash: s.contentHash,
    startServiceUs: s.startServiceUs,
    endServiceUs: s.endServiceUs
  }))
}

function computeSourceHashes(
  recording: ServiceRecordingMetadata,
  segments: readonly SegmentTiming[]
): Record<string, string> {
  const segmentIds = segments
    .map((s) => `${s.sequence}:${s.contentHash}`)
    .sort()
    .join('|')
  const transcriptHash = hashStringFnv1a(segmentIds || 'empty')
  return {
    transcript: transcriptHash,
    transcriptSegmentCount: String(segments.length),
    recordingId: recording.recordingId,
    recordingFinalizedAt: recording.finalizedAt ?? 'unknown',
    recordingSampleCount: String(recording.sampleCount)
  }
}

/**
 * Compute reviewer-turn preserve/stale sets based on transcript contentHash.
 * A reviewer turn is preserved when every transcript_segment_id it pins still
 * exists and its contentHash is unchanged. Otherwise the turn is stale.
 */
function partitionReviewerTurns(
  reviewerTurns: readonly SpeakerTurn[],
  segments: readonly SegmentTiming[]
): { preserve: SpeakerTurn[]; stale: SpeakerTurn[] } {
  const hashById = new Map<string, string>()
  for (const seg of segments) hashById.set(seg.id, seg.contentHash)

  const preserve: SpeakerTurn[] = []
  const stale: SpeakerTurn[] = []
  for (const turn of reviewerTurns) {
    if (turn.transcriptSegmentIds.length === 0) {
      // Whole-recording reviewer turn — always preserve; transcript hash n/a.
      preserve.push(turn)
      continue
    }
    let unchanged = true
    for (const segId of turn.transcriptSegmentIds) {
      if (!hashById.has(segId)) {
        unchanged = false
        break
      }
    }
    if (unchanged) preserve.push(turn)
    else stale.push(turn)
  }
  return { preserve, stale }
}

export interface DiarizationRunOutcome {
  status: 'ok' | 'skipped' | 'failed' | 'cancelled'
  reason?: string
  run?: DiarizationRun
  summary?: DiarizationRunSummary
}

async function loadTipTranscriptSegments(serviceRunId: string): Promise<SegmentTiming[]> {
  const session = await transcriptRepository.getSessionForRun(serviceRunId)
  if (session?.retentionMode !== 'SAVE_LOCAL') return []
  const segments = transcriptRepository.listSavedSegmentTimings(session.id)
  return tipTranscriptSegments(segments)
}

async function listAllServiceEventsForRun(
  serviceRunId: string
): Promise<Awaited<ReturnType<typeof serviceEventRepository.list>>> {
  const all: Awaited<ReturnType<typeof serviceEventRepository.list>> = []
  let afterSequence: number | undefined
  const pageSize = 5000
  while (true) {
    const page = await serviceEventRepository.list(serviceRunId, {
      afterSequence,
      limit: pageSize
    })
    all.push(...page)
    if (page.length < pageSize) break
    const lastSeq = page[page.length - 1]?.sequence
    if (lastSeq === undefined || lastSeq === afterSequence) break
    afterSequence = lastSeq
  }
  return all
}

async function loadWorshipSpansForRun(
  serviceRunId: string,
  strict = false
): Promise<WorshipTimeSpan[]> {
  try {
    const [events, timeline] = await Promise.all([
      strict
        ? listAllServiceEventsForRun(serviceRunId)
        : listAllServiceEventsForRun(serviceRunId).catch(() => []),
      strict
        ? serviceTimelineRepository.getCurrentTimeline(serviceRunId)
        : serviceTimelineRepository.getCurrentTimeline(serviceRunId).catch(() => null)
    ])
    return extractActiveSongSpans(events, timeline?.segments ?? [])
  } catch (error) {
    if (strict) throw error
    return []
  }
}

export const voiceSplits = new VoiceSplitCoordinator(findFinalizedRecordingForRun, (id) =>
  loadWorshipSpansForRun(id, true)
)

async function runDiarizationOnce(
  serviceRunId: string,
  options: { adapter?: DiarizationAdapter; regenerate?: boolean; started?: () => void } = {}
): Promise<DiarizationRunOutcome> {
  assertPostServiceOnly('post_service')

  if (getAppSettings().speakerDetectionEnabled !== true) {
    return { status: 'skipped', reason: 'speaker-detection-disabled' }
  }
  const recording = findFinalizedRecordingForRun(serviceRunId)
  if (!recording) {
    return { status: 'skipped', reason: 'no-finalized-recording' }
  }
  if ((await serviceEventRepository.getOpenRun())?.id === serviceRunId) {
    return { status: 'skipped', reason: 'service-in-progress' }
  }
  const localModels = options.adapter
    ? null
    : await resolveVerifiedSpeakerPack(app.getPath('userData'))
  if (!options.adapter && !localModels) return { status: 'skipped', reason: 'speaker-pack-missing' }
  let usedFallback = false
  const adapter =
    options.adapter ??
    createSherpaSpeakerDiarizationAdapter({
      modelPaths: localModels,
      worshipSpans: await loadWorshipSpansForRun(serviceRunId),
      onRunResult: (info) => {
        usedFallback = info.usedFallback
      }
    })
  if (getAppSettings().speakerDetectionEnabled !== true)
    return { status: 'skipped', reason: 'speaker-detection-disabled' }
  if (controllersByRun.has(serviceRunId)) return { status: 'skipped', reason: 'already-running' }
  const controller = beginRunController(serviceRunId)
  const initialProfileId = adapter.profileId
  const initialConfigVersion =
    initialProfileId === 'real_model_shipped'
      ? SHERPA_DIARIZATION_CONFIG_VERSION
      : SPEAKER_DIARIZE_CONFIG_VERSION

  let analysisRunId: string | null = null
  let diarizationRunId: string | null = null

  try {
    const segments =
      // A manual Review request may follow explicit offline transcription.
      // Use only saved timestamps and IDs, even if live retention is now off.
      options.regenerate || getEffectiveTranscriptRetentionMode(serviceRunId) === 'SAVE_LOCAL'
        ? await loadTipTranscriptSegments(serviceRunId)
        : []
    const sourceHashes = computeSourceHashes(recording, segments)

    // Snapshot reviewer turns from the CURRENT run BEFORE we open a new
    // diarization run (which would supersede CURRENT and hide those turns).
    const priorReviewer = await listReviewerTurnsForCurrentRun(serviceRunId)
    const { preserve, stale } = partitionReviewerTurns(priorReviewer, segments)

    // Provenance envelope reuses transcriptRepository.startAnalysisRun.
    const analysis = await transcriptRepository.startAnalysisRun({
      serviceRunId,
      featureId: SPEAKER_DIARIZE_FEATURE_ID,
      taskId: SPEAKER_DIARIZE_TASK_ID,
      configVersion: initialConfigVersion,
      schemaVersion: '1',
      sourceHashes: {
        ...sourceHashes,
        profileId: initialProfileId,
        regenerate: options.regenerate ? 'true' : 'false'
      }
    })
    analysisRunId = analysis.id

    const diarizationRun = await startDiarizationRun({
      serviceRunId,
      recordingId: recording.recordingId,
      profileId: initialProfileId,
      configVersion: initialConfigVersion,
      analysisRunId,
      sourceHashes
    })
    diarizationRunId = diarizationRun.id
    options.started?.()

    if (controller.signal.aborted || getAppSettings().speakerDetectionEnabled !== true) {
      throw Object.assign(new Error('Diarization run cancelled'), { name: 'AbortError' })
    }
    await waitUntilQuiet(controller)
    if (controller.signal.aborted || getAppSettings().speakerDetectionEnabled !== true) {
      throw Object.assign(new Error('Diarization run cancelled'), { name: 'AbortError' })
    }

    const adapterInput: DiarizationAdapterInput = {
      serviceRunId,
      recording: {
        recordingId: recording.recordingId,
        fileName: recording.fileName,
        serviceRunId: recording.serviceRunId,
        sampleRate: recording.sampleRate,
        channelCount: recording.channelCount,
        sampleCount: recording.sampleCount,
        finalizedAt: recording.finalizedAt ?? new Date().toISOString(),
        serviceTimeOriginUs: recording.serviceTimeOriginUs
      },
      transcriptSegments: toAdapterSegments(segments),
      signal: controller.signal,
      yieldIfBusy: () => waitUntilQuiet(controller)
    }

    const output: DiarizationAdapterOutput = await adapter.run(adapterInput)

    if (controller.signal.aborted || getAppSettings().speakerDetectionEnabled !== true) {
      throw Object.assign(new Error('Diarization run cancelled'), { name: 'AbortError' })
    }

    if (findFinalizedRecordingForRun(serviceRunId)?.recordingId !== recording.recordingId) {
      throw Object.assign(new Error('Recording removed or replaced'), { name: 'AbortError' })
    }
    const effectiveProfileId = usedFallback ? 'manual_baseline' : initialProfileId
    const effectiveConfigVersion =
      effectiveProfileId === 'real_model_shipped'
        ? SHERPA_DIARIZATION_CONFIG_VERSION
        : SPEAKER_DIARIZE_CONFIG_VERSION

    const finalRun = await completeDiarizationRun(diarizationRun.id, {
      status: 'COMPLETE',
      clusters: output.clusters,
      turns: output.turns,
      preserveReviewerTurns: preserve,
      staleReviewerTurns: stale,
      profileId: effectiveProfileId,
      configVersion: effectiveConfigVersion
    })

    await transcriptRepository.completeAnalysisRun(analysisRunId, 'COMPLETE')

    const summary = await summarizeDiarizationRun(finalRun.id)
    return { status: 'ok', run: finalRun, summary: summary ?? undefined }
  } catch (err) {
    const aborted = err instanceof Error && err.name === 'AbortError'
    const outcomeStatus: DiarizationRunOutcome['status'] = aborted ? 'cancelled' : 'failed'
    const message = err instanceof Error ? err.message : String(err)

    if (diarizationRunId) {
      await completeDiarizationRun(diarizationRunId, {
        status: aborted ? 'CANCELLED' : 'FAILED',
        failureReason: message
      }).catch(() => undefined)
    }
    if (analysisRunId) {
      await transcriptRepository
        .completeAnalysisRun(analysisRunId, aborted ? 'CANCELLED' : 'FAILED', message)
        .catch(() => undefined)
    }
    return { status: outcomeStatus, reason: message }
  } finally {
    clearRunController(serviceRunId, controller)
  }
}

// Wait for the RUNNING row (or skip), never for inference. The ML scheduler
// serializes native work. Service Review can now track the job immediately.
export function beginPostServiceDetection(serviceRunId: string): Promise<void> {
  return new Promise<void>((resolve) => {
    void runDiarizationOnce(serviceRunId, { started: resolve }).then(
      () => resolve(),
      () => resolve()
    )
  })
}

export function cancelAllSpeakerDetection(): void {
  voiceSplits.invalidate()
  for (const controller of controllersByRun.values()) controller.abort()
}

/** Post-service schedule — never blocks the caller. */
export function scheduleDiarizationForRun(serviceRunId: string): void {
  scheduleChain = scheduleChain
    .then(async () => {
      try {
        await runDiarizationOnce(serviceRunId)
      } catch {
        // Diarization must never block endRun.
      }
    })
    .catch(() => undefined)
}

/** Operator regenerate — awaited so IPC can return the outcome. */
export async function regenerateDiarizationForRun(
  serviceRunId: string,
  options: { adapter?: DiarizationAdapter } = {}
): Promise<DiarizationRunOutcome> {
  voiceSplits.invalidate(serviceRunId)
  const outcome = await runDiarizationOnce(serviceRunId, { ...options, regenerate: true })
  return outcome
}

/** Cancel in-flight diarization for a run. */
export function cancelDiarizationForRun(serviceRunId: string): boolean {
  const cancelled = voiceSplits.invalidate(serviceRunId)
  const controller = controllersByRun.get(serviceRunId)
  if (!controller) return cancelled
  controller.abort()
  controllersByRun.delete(serviceRunId)
  return true
}

/** Explicit delete — used by operator IPC and cascade paths. */
export async function deleteDiarizationForRun(
  serviceRunId: string
): Promise<{ runsDeleted: number; turnsDeleted: number; clustersDeleted: number }> {
  cancelDiarizationForRun(serviceRunId)
  const priorRuns = await listDiarizationRunsForService(serviceRunId).catch(() => [])
  const result = await purgeDiarizationForRun(serviceRunId)
  for (const run of priorRuns) {
    purgeRunClusterCentroids(run.id)
  }
  return result
}

/** Read helpers. */
export async function getCurrentDiarizationRun(
  serviceRunId: string
): Promise<DiarizationRun | null> {
  return getLatestDiarizationRun(serviceRunId)
}

export async function listDiarizationTurns(
  diarizationRunId: string,
  options?: { limit?: number; offset?: number }
): Promise<SpeakerTurn[]> {
  return listTurnsForRun(diarizationRunId, options)
}

export async function listDiarizationClusters(
  diarizationRunId: string
): Promise<Awaited<ReturnType<typeof listClustersForRun>>> {
  return listClustersForRun(diarizationRunId)
}

export async function getDiarizationSummary(
  serviceRunId: string
): Promise<DiarizationRunSummary | null> {
  const run = await getLatestDiarizationRun(serviceRunId)
  if (!run) return null
  return summarizeDiarizationRun(run.id)
}

/** Await in-flight scheduling (tests + endRun). */
export async function flushDiarization(): Promise<void> {
  await scheduleChain
}

export function resetDiarizationHostForTests(): void {
  voiceSplits.invalidate()
  for (const controller of controllersByRun.values()) {
    controller.abort()
  }
  controllersByRun.clear()
  scheduleChain = Promise.resolve()
}

/**
 * Test-only accessor. Never used in production — exposed so the host tests
 * can verify pause/resume behaviour during live yield.
 */
export function isControllerPausedForTests(serviceRunId: string): boolean {
  const controller = controllersByRun.get(serviceRunId) as RunController | undefined
  return Boolean(controller?.paused)
}

// -------------------- Reviewer mutations (VRS-278) --------------------

/**
 * Reviewer edits from Service Review / Archive detail. Delegates persistence
 * to the diarization repository, which never touches transcript text or Live
 * state. These wrappers exist so IPC (`speakerDiarization:*`) can call one
 * host module the tests / invariants already stub.
 */

export async function reviewerSplitTurn(input: SplitTurnInput): Promise<{
  originalTurnId: string
  reviewerTurns: SpeakerTurn[]
}> {
  return splitTurnRepo(input)
}

export async function reviewerMergeTurns(input: MergeTurnsInput): Promise<SpeakerTurn> {
  return mergeTurnsRepo(input)
}

export async function reviewerRelabelCluster(
  input: RelabelClusterInput
): Promise<Awaited<ReturnType<typeof relabelClusterRepo>>> {
  return relabelClusterRepo(input)
}

export async function reviewerCorrectBoundary(input: CorrectBoundaryInput): Promise<SpeakerTurn> {
  return correctBoundary(input)
}

export async function reviewerAssignTurnToCluster(
  input: AssignTurnToClusterInput
): Promise<SpeakerTurn> {
  return assignTurnToCluster(input)
}

export async function reviewerMergeClusters(
  input: MergeClustersInput
): Promise<{ reassignedTurns: number }> {
  return mergeClustersRepo(input)
}

export async function reviewerSplitClusterFromTurn(
  input: SplitClusterFromTurnInput
): Promise<Awaited<ReturnType<typeof splitClusterFromTurnRepo>>> {
  return splitClusterFromTurnRepo(input)
}

/**
 * Return a local-file URI for the retained recording that the given service
 * run diarized. `null` when no finalized recording exists (retention off /
 * wiped) so the UI can render an honest empty state instead of a broken
 * audio element.
 */
export function getRecordingPlaybackUri(serviceRunId: string): string | null {
  const recording = findFinalizedRecordingForRun(serviceRunId)
  if (!recording) return null
  const dir = getRecordingsDir()
  const abs = path.join(dir, recording.fileName)
  if (!fs.existsSync(abs)) return null
  return toLocalFileUrl(abs)
}

// Re-export attach helper for tests + admin scripts that want the raw envelope.
export { attachAnalysisRunId }
