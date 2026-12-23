import { listTurnsForRun } from '../../../src/db/repositories/diarizationRepository'
/**
 * VRS-276 — speakerDiarizationHost: retention gate, missing recording, live
 * yield, cancel, reviewer preserve/stale, provenance analysis run pins.
 */

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

jest.mock('electron', () => ({
  app: {
    getPath: () => os.tmpdir()
  }
}))

let mockEnabled = true
jest.mock('../../../src/main/speakerDiarization/speakerPack', () => ({
  ...jest.requireActual('../../../src/main/speakerDiarization/speakerPack'),
  resolveVerifiedSpeakerPack: async () => ({ embeddingModel: 'test', segmentationModel: 'test' })
}))
jest.mock('../../../src/main/speakerDiarization/sherpaSpeakerDiarizationAdapter', () => ({
  createSherpaSpeakerDiarizationAdapter: () =>
    jest.requireActual('../../../src/main/speakerDiarization/manualBaselineAdapter')
      .manualBaselineAdapter
}))
let currentRetentionMode: 'OFF' | 'SESSION_ONLY' | 'SAVE_LOCAL' = 'SAVE_LOCAL'
jest.mock('../../../src/main/store', () => ({
  getAppSettings: () => ({
    speakerDetectionEnabled: mockEnabled,
    transcriptRetentionMode: currentRetentionMode
  })
}))

import { setRecordingsDirForTests } from '../../../src/main/recording/recordingService'
import {
  resetArchiveLiveWorkloadProvider,
  setArchiveLiveWorkloadProvider
} from '../../../src/main/serviceArchive/liveWorkload'
import { createAudioTopology } from '../../../src/shared/audioTopology'
import {
  SERVICE_RECORDING_METADATA_VERSION,
  type ServiceRecordingMetadata
} from '../../../src/shared/serviceRecording'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { getDb } from '../../../src/db/db'
import { startRun, endRun } from '../../../src/db/repositories/serviceEventRepository'
import {
  appendCommittedSegment,
  openOrGetTranscriptSession,
  listAnalysisRuns
} from '../../../src/db/repositories/transcriptRepository'
import {
  cancelDiarizationForRun,
  findFinalizedRecordingForRun,
  flushDiarization,
  getCurrentDiarizationRun,
  getDiarizationSummary,
  isControllerPausedForTests,
  regenerateDiarizationForRun,
  resetDiarizationHostForTests,
  scheduleDiarizationForRun
} from '../../../src/main/speakerDiarization/speakerDiarizationHost'
import { manualBaselineAdapter } from '../../../src/main/speakerDiarization/manualBaselineAdapter'
import { listReviewerTurnsForCurrentRun } from '../../../src/db/repositories/diarizationRepository'
import { speakerTurns } from '../../../src/db/schema'

const RUN_ID_COUNTER = { n: 0 }

async function seedRunWithTranscript(text = 'hello world'): Promise<string> {
  RUN_ID_COUNTER.n += 1
  const run = await startRun({
    title: `Diarization host test ${RUN_ID_COUNTER.n}`,
    startSource: 'EXPLICIT'
  })
  const session = await openOrGetTranscriptSession({
    serviceRunId: run.id,
    providerId: 'test',
    modelId: 'test',
    backendId: 'test',
    policyId: 'test',
    retentionMode: 'SAVE_LOCAL'
  })
  if (!session) throw new Error('failed to open transcript session in test')
  await appendCommittedSegment({
    sessionId: session.id,
    serviceRunId: run.id,
    text,
    startServiceUs: 0,
    endServiceUs: 1_000_000,
    hypothesisWindowStartMs: null,
    hypothesisWindowEndMs: null,
    language: 'en',
    confidence: 0.9
  })
  await endRun(run.id)
  return run.id
}

function writeFinalizedSidecar(dir: string, serviceRunId: string, recordingId = 'rec-1'): void {
  const topology = createAudioTopology({
    channelCount: 1,
    provenance: 'CAPTURE_DEVICE',
    idPrefix: 'device:mic-1',
    layout: 'mono',
    sampleRate: 48_000,
    sampleFormat: 'f32'
  })
  const metadata: ServiceRecordingMetadata = {
    version: SERVICE_RECORDING_METADATA_VERSION,
    recordingId,
    fileName: `${recordingId}.wav`,
    serviceRunId,
    deviceId: 'mic-1',
    topology,
    sampleRate: 48_000,
    channelCount: 1,
    sampleFormat: 'pcm_s16le',
    sampleCount: 48_000 * 10,
    serviceTimeOriginUs: 0,
    clockMappingSegmentIds: [],
    discontinuities: [],
    createdAt: new Date().toISOString(),
    finalizedAt: new Date().toISOString(),
    byteLength: 48_000 * 10 * 2
  }
  fs.writeFileSync(path.join(dir, `${recordingId}.json`), JSON.stringify(metadata), 'utf8')
  // Placeholder wav to satisfy any listing (host does not read it directly).
  fs.writeFileSync(path.join(dir, `${recordingId}.wav`), Buffer.alloc(0))
}

describe('speakerDiarizationHost (VRS-276)', () => {
  let recordingsDir: string

  beforeEach(() => {
    createTestDatabase({ seedCanonical: false })
    recordingsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'versai-diarize-host-'))
    setRecordingsDirForTests(recordingsDir)
    resetDiarizationHostForTests()
    resetArchiveLiveWorkloadProvider()
    mockEnabled = true
    currentRetentionMode = 'SAVE_LOCAL'
  })

  afterEach(() => {
    resetDiarizationHostForTests()
    resetArchiveLiveWorkloadProvider()
    setRecordingsDirForTests(null)
    fs.rmSync(recordingsDir, { recursive: true, force: true })
    closeActiveTestDatabase()
    mockEnabled = true
    currentRetentionMode = 'SAVE_LOCAL'
  })

  it('skips when detection is disabled (privacy gate)', async () => {
    const runId = await seedRunWithTranscript()
    writeFinalizedSidecar(recordingsDir, runId)
    mockEnabled = false

    const outcome = await regenerateDiarizationForRun(runId)
    expect(outcome.status).toBe('skipped')
    expect(outcome.reason).toBe('speaker-detection-disabled')
    expect(await getCurrentDiarizationRun(runId)).toBeNull()
  })

  it('skips when there is no finalized recording sidecar for the run', async () => {
    const runId = await seedRunWithTranscript()
    // No sidecar written.
    const outcome = await regenerateDiarizationForRun(runId)
    expect(outcome.status).toBe('skipped')
    expect(outcome.reason).toBe('no-finalized-recording')
  })

  it('skips when the sidecar exists but has never been finalized', async () => {
    const runId = await seedRunWithTranscript()
    writeFinalizedSidecar(recordingsDir, runId)
    // Overwrite with finalizedAt null so the gate must reject it.
    const sidecarPath = path.join(recordingsDir, 'rec-1.json')
    const raw = JSON.parse(fs.readFileSync(sidecarPath, 'utf8')) as ServiceRecordingMetadata
    fs.writeFileSync(sidecarPath, JSON.stringify({ ...raw, finalizedAt: null }))

    const outcome = await regenerateDiarizationForRun(runId)
    expect(outcome.status).toBe('skipped')
    expect(outcome.reason).toBe('no-finalized-recording')
    expect(findFinalizedRecordingForRun(runId)).toBeNull()
  })

  it('can process saved audio without reading retained text when transcription is off', async () => {
    const runId = await seedRunWithTranscript()
    writeFinalizedSidecar(recordingsDir, runId)
    currentRetentionMode = 'OFF'
    const result = await regenerateDiarizationForRun(runId, {
      adapter: {
        profileId: 'manual_baseline',
        run: async (input) => {
          expect(input.transcriptSegments).toEqual([
            expect.objectContaining({
              id: expect.any(String),
              startServiceUs: 0,
              endServiceUs: 1000000,
              text: ''
            })
          ])
          return manualBaselineAdapter.run(input)
        }
      }
    })
    expect(result.status).toBe('ok')
    expect((await listTurnsForRun(result.run!.id))[0].transcriptSegmentIds).toHaveLength(1)
  })

  it('runs with manual_baseline, pins provenance, and produces a CURRENT diarization run', async () => {
    const runId = await seedRunWithTranscript()
    writeFinalizedSidecar(recordingsDir, runId)

    const outcome = await regenerateDiarizationForRun(runId)
    expect(outcome.status).toBe('ok')
    expect(outcome.run?.status).toBe('COMPLETE')
    expect(outcome.run?.versionStatus).toBe('CURRENT')
    expect(outcome.run?.profileId).toBe('manual_baseline')
    expect(outcome.run?.configVersion).toBe('diarization-manual-baseline-v1')
    expect(outcome.run?.featureId).toBe('speaker-perception')
    expect(outcome.run?.taskId).toBe('speaker.diarize')
    expect(outcome.summary?.turnCount).toBe(1)
    expect(outcome.summary?.clusterCount).toBe(1)

    const analyses = await listAnalysisRuns(runId)
    const diarization = analyses.find((a) => a.taskId === 'speaker.diarize')
    expect(diarization?.status).toBe('COMPLETE')
    expect(diarization?.featureId).toBe('speaker-perception')
    expect(diarization?.configVersion).toBe('diarization-manual-baseline-v1')

    const summary = await getDiarizationSummary(runId)
    expect(summary?.turnCount).toBe(1)
  })

  it('increments version + supersedes prior CURRENT on regenerate; keeps prior turns', async () => {
    const runId = await seedRunWithTranscript()
    writeFinalizedSidecar(recordingsDir, runId)

    const first = await regenerateDiarizationForRun(runId)
    expect(first.run?.version).toBe(1)
    const second = await regenerateDiarizationForRun(runId)
    expect(second.run?.version).toBe(2)

    const db = getDb()
    const turnCount = db
      .select()
      .from(speakerTurns)
      .all()
      .filter((row) => row.serviceRunId === runId).length
    expect(turnCount).toBeGreaterThanOrEqual(2) // v1 turn preserved + v2 turn.
  })

  it('preserves reviewer turns whose transcript coverage still resolves; marks orphaned reviewer turns stale', async () => {
    const runId = await seedRunWithTranscript('sermon body one')
    writeFinalizedSidecar(recordingsDir, runId)

    // v1 seeded.
    await regenerateDiarizationForRun(runId)
    const currentAfterV1 = await getCurrentDiarizationRun(runId)
    expect(currentAfterV1).not.toBeNull()
    const repo = await import('../../../src/db/repositories/diarizationRepository')
    const [autoTurn] = await repo.listTurnsForRun(currentAfterV1!.id)
    expect(autoTurn).toBeDefined()

    // Reviewer turn — pins the same transcript segment ids that still exist.
    getDb()
      .insert(speakerTurns)
      .values({
        id: 'reviewer-preserve',
        diarizationRunId: currentAfterV1!.id,
        serviceRunId: runId,
        recordingId: currentAfterV1!.recordingId,
        speakerClusterId: null,
        source: 'reviewer',
        stale: false,
        transcriptSegmentIdsJson: JSON.stringify(autoTurn!.transcriptSegmentIds),
        startServiceUs: autoTurn!.startServiceUs,
        endServiceUs: autoTurn!.endServiceUs,
        overlap: false,
        gapAfterUs: null,
        confidence: null,
        notes: 'preserve reviewer',
        createdAt: new Date()
      })
      .run()

    // Reviewer turn — pins a transcript segment id that has never existed.
    getDb()
      .insert(speakerTurns)
      .values({
        id: 'reviewer-orphan',
        diarizationRunId: currentAfterV1!.id,
        serviceRunId: runId,
        recordingId: currentAfterV1!.recordingId,
        speakerClusterId: null,
        source: 'reviewer',
        stale: false,
        transcriptSegmentIdsJson: JSON.stringify(['seg-does-not-exist']),
        startServiceUs: 0,
        endServiceUs: 1_000_000,
        overlap: false,
        gapAfterUs: null,
        confidence: null,
        notes: 'orphan reviewer',
        createdAt: new Date()
      })
      .run()

    // Regenerate; unchanged reviewer preserved; orphan reviewer marked stale.
    await regenerateDiarizationForRun(runId)
    const reviewerOnCurrent = await listReviewerTurnsForCurrentRun(runId)
    const preserved = reviewerOnCurrent.filter((t) => !t.stale)
    const stale = reviewerOnCurrent.filter((t) => t.stale)
    expect(preserved).toHaveLength(1)
    expect(preserved[0]!.notes).toBe('preserve reviewer')
    expect(stale).toHaveLength(1)
    expect(stale[0]!.notes).toBe('orphan reviewer')
  })

  it('cancels an in-flight run via cancelDiarizationForRun', async () => {
    const runId = await seedRunWithTranscript()
    writeFinalizedSidecar(recordingsDir, runId)

    let yielded = false
    setArchiveLiveWorkloadProvider(() => ({
      serviceRunActive: !yielded,
      asrBusy: false,
      presentationBusy: false
    }))

    const pending = regenerateDiarizationForRun(runId)
    // Wait one tick so the host has entered its waitUntilQuiet loop.
    await new Promise((r) => setTimeout(r, 50))
    // Now cancel and release the yield.
    const cancelled = cancelDiarizationForRun(runId)
    expect(cancelled).toBe(true)
    yielded = true
    const outcome = await pending
    expect(outcome.status).toBe('cancelled')

    const analyses = await listAnalysisRuns(runId)
    const diarization = analyses.find((a) => a.taskId === 'speaker.diarize')
    expect(diarization?.status).toBe('CANCELLED')
  })

  it('pauses under live workload and resumes when Live goes quiet', async () => {
    const runId = await seedRunWithTranscript()
    writeFinalizedSidecar(recordingsDir, runId)

    let busy = true
    setArchiveLiveWorkloadProvider(() => ({
      serviceRunActive: busy,
      asrBusy: false,
      presentationBusy: false
    }))

    const pending = regenerateDiarizationForRun(runId)
    // Give the host time to enter the yield loop.
    await new Promise((r) => setTimeout(r, 100))
    expect(isControllerPausedForTests(runId)).toBe(true)
    busy = false
    const outcome = await pending
    expect(outcome.status).toBe('ok')
    expect(isControllerPausedForTests(runId)).toBe(false)
  })

  it('scheduleDiarizationForRun is fire-and-forget and completes via flushDiarization', async () => {
    const runId = await seedRunWithTranscript()
    writeFinalizedSidecar(recordingsDir, runId)

    scheduleDiarizationForRun(runId)
    await flushDiarization()
    const current = await getCurrentDiarizationRun(runId)
    expect(current?.status).toBe('COMPLETE')
  })

  it('manualBaselineAdapter offsets whole-recording fallback by serviceTimeOriginUs', async () => {
    const res = await manualBaselineAdapter.run({
      serviceRunId: 'r-origin',
      recording: {
        id: 'rec-1',
        audioPath: 'unused.wav',
        sampleRate: 48_000,
        channels: 1,
        sampleCount: 48_000 * 12,
        serviceTimeOriginUs: 25_000_000
      },
      transcriptSegments: []
    })
    expect(res.unavailableReason).toBeUndefined()
    expect(res.turns).toHaveLength(1)
    expect(res.turns[0]?.startServiceUs).toBe(25_000_000)
    expect(res.turns[0]?.endServiceUs).toBe(37_000_000)
  })
})
