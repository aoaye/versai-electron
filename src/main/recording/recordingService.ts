import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import {
  RECORDING_DIR_NAME,
  SERVICE_RECORDING_METADATA_VERSION,
  assertSingleRecordingDevice,
  serviceRecordingMetadataSchema,
  type RecordingDiscontinuity,
  type RecordingRetentionResult,
  type RecordingWipeResult,
  type ServiceRecordingListItem,
  type ServiceRecordingMetadata,
  type ServiceRecordingStatus,
  type StartServiceRecordingInput
} from '../../shared/serviceRecording'
import { asAudioTopology } from '../../shared/audioTopology'
import { WavWriter } from './wavWriter'
import { pruneRecordings, wipeRecordings } from './retention'

interface ActiveRecording {
  recordingId: string
  fileName: string
  wavPath: string
  metaPath: string
  writer: WavWriter
  metadata: ServiceRecordingMetadata
  startedAt: string
}

let active: ActiveRecording | null = null

/** Override recordings root for unit tests. */
let recordingsDirOverride: string | null = null

export function setRecordingsDirForTests(dir: string | null): void {
  recordingsDirOverride = dir
}

export function getRecordingsDir(): string {
  if (recordingsDirOverride) return recordingsDirOverride
  return path.join(app.getPath('userData'), RECORDING_DIR_NAME)
}

function ensureRecordingsDir(): string {
  const dir = getRecordingsDir()
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

function timestampFileStem(date = new Date()): string {
  const iso = date.toISOString().replace(/[:.]/g, '-')
  return `service-${iso}`
}

function writeSidecar(metaPath: string, metadata: ServiceRecordingMetadata): void {
  fs.writeFileSync(metaPath, `${JSON.stringify(metadata, null, 2)}\n`, 'utf8')
}

function readSidecar(metaPath: string): ServiceRecordingMetadata | null {
  try {
    const raw = JSON.parse(fs.readFileSync(metaPath, 'utf8'))
    const parsed = serviceRecordingMetadataSchema.safeParse(raw)
    if (!parsed.success) return null
    return {
      ...parsed.data,
      topology: asAudioTopology(parsed.data.topology)
    }
  } catch {
    return null
  }
}

export function getRecordingStatus(): ServiceRecordingStatus {
  if (!active) {
    return {
      active: false,
      recordingId: null,
      fileName: null,
      sampleCount: 0,
      channelCount: 0,
      sampleRate: 0,
      serviceRunId: null,
      startedAt: null
    }
  }
  return {
    active: true,
    recordingId: active.recordingId,
    fileName: active.fileName,
    sampleCount: active.writer.sampleCount,
    channelCount: active.writer.channelCount,
    sampleRate: active.writer.sampleRate,
    serviceRunId: active.metadata.serviceRunId,
    startedAt: active.startedAt
  }
}

export function startRecording(input: StartServiceRecordingInput): ServiceRecordingStatus {
  if (active) {
    throw new Error('A recording is already active. Stop it before starting another.')
  }

  const deviceId = assertSingleRecordingDevice(input.deviceId)
  if (input.channelCount !== input.topology.channelCount) {
    throw new Error(
      `channelCount (${input.channelCount}) does not match topology.channelCount (${input.topology.channelCount})`
    )
  }

  const dir = ensureRecordingsDir()
  const recordingId = randomUUID()
  const fileStem = `${timestampFileStem()}-${recordingId.slice(0, 8)}`
  const fileName = `${fileStem}.wav`
  const wavPath = path.join(dir, fileName)
  const metaPath = path.join(dir, `${fileStem}.json`)
  const createdAt = new Date().toISOString()

  const writer = new WavWriter({
    filePath: wavPath,
    sampleRate: input.sampleRate,
    channelCount: input.channelCount,
    sampleFormat: 'pcm_s16le'
  })

  const metadata: ServiceRecordingMetadata = {
    version: SERVICE_RECORDING_METADATA_VERSION,
    recordingId,
    fileName,
    serviceRunId: input.serviceRunId,
    deviceId,
    topology: asAudioTopology(input.topology),
    sampleRate: input.sampleRate,
    channelCount: input.channelCount,
    sampleFormat: 'pcm_s16le',
    sampleCount: 0,
    serviceTimeOriginUs: input.serviceTimeOriginUs,
    clockMappingSegmentIds: [...(input.clockMappingSegmentIds ?? [])],
    discontinuities: [],
    createdAt,
    finalizedAt: null,
    byteLength: null
  }

  writeSidecar(metaPath, metadata)
  active = {
    recordingId,
    fileName,
    wavPath,
    metaPath,
    writer,
    metadata,
    startedAt: createdAt
  }
  return getRecordingStatus()
}

export function appendRecordingFloat32(interleaved: Float32Array): void {
  if (!active) return
  try {
    active.writer.writeFloat32Interleaved(interleaved)
    active.metadata.sampleCount = active.writer.sampleCount
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    recordDiscontinuity(`append_frame_error:${message}`)
  }
}

export function appendRecordingInt16(interleaved: Int16Array): void {
  if (!active) return
  try {
    active.writer.writeInt16Interleaved(interleaved)
    active.metadata.sampleCount = active.writer.sampleCount
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    recordDiscontinuity(`append_frame_error:${message}`)
  }
}

export function recordDiscontinuity(reason: string): void {
  if (!active) return
  const entry: RecordingDiscontinuity = {
    atSample: active.writer.sampleCount,
    reason,
    detectedAt: new Date().toISOString()
  }
  active.metadata.discontinuities.push(entry)
  writeSidecar(active.metaPath, active.metadata)
}

export function addClockMappingSegmentId(segmentId: string): void {
  if (!active) return
  if (!active.metadata.clockMappingSegmentIds.includes(segmentId)) {
    active.metadata.clockMappingSegmentIds.push(segmentId)
    writeSidecar(active.metaPath, active.metadata)
  }
}

export function stopRecording(): ServiceRecordingMetadata {
  if (!active) {
    throw new Error('No active recording to stop.')
  }
  const current = active
  const { sampleCount, byteLength } = current.writer.finalize()
  const finalizedAt = new Date().toISOString()
  const metadata: ServiceRecordingMetadata = {
    ...current.metadata,
    sampleCount,
    finalizedAt,
    byteLength
  }
  writeSidecar(current.metaPath, metadata)
  active = null
  return metadata
}

export function listRecordings(): ServiceRecordingListItem[] {
  const dir = getRecordingsDir()
  if (!fs.existsSync(dir)) return []
  const items: ServiceRecordingListItem[] = []
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.wav')) continue
    const wavPath = path.join(dir, name)
    let stat: fs.Stats
    try {
      stat = fs.statSync(wavPath)
    } catch {
      continue
    }
    if (!stat.isFile()) continue
    const metaPath = path.join(dir, name.replace(/\.wav$/i, '.json'))
    const metadata = fs.existsSync(metaPath) ? readSidecar(metaPath) : null
    items.push({
      recordingId: metadata?.recordingId ?? name,
      fileName: name,
      wavPath,
      metadataPath: metaPath,
      metadata,
      mtimeMs: stat.mtimeMs,
      byteLength: stat.size
    })
  }
  items.sort((a, b) => b.mtimeMs - a.mtimeMs)
  return items
}

export function runRetention(options: {
  retentionDays: number
  maxGb: number
}): RecordingRetentionResult {
  const excludePaths = active ? [active.wavPath, active.metaPath] : []
  return pruneRecordings({
    recordingsDir: getRecordingsDir(),
    retentionDays: options.retentionDays,
    maxBytes: Math.max(0, options.maxGb) * 1024 * 1024 * 1024,
    nowMs: Date.now(),
    excludePaths
  })
}

export function wipeAllRecordings(): RecordingWipeResult {
  if (active) {
    throw new Error('Stop the active recording before wiping recordings.')
  }
  return wipeRecordings(getRecordingsDir())
}

/** Test helper: clear in-memory active session without finalizing. */
export function resetRecordingServiceForTests(): void {
  if (active) {
    active.writer.abort()
    active = null
  }
}
