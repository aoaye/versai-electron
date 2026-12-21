/** Optional local service recording contract (VRS-141). */

import { z } from 'zod'
import { audioTopologySchema, type AudioTopology } from './audioTopology'

export const SERVICE_RECORDING_METADATA_VERSION = 1 as const

export const RECORDING_DIR_NAME = 'recordings'

export const RECORDING_AUDIO_EXTENSIONS = ['.m4a', '.ogg', '.opus', '.wav'] as const
export const RECORDING_SAMPLE_FORMATS = ['pcm_s16le', 'aac', 'opus'] as const
export type RecordingSampleFormat = (typeof RECORDING_SAMPLE_FORMATS)[number]

/** True if `fileName` ends with a supported service recording audio extension. */
export function isRecordingAudioFileName(fileName: string): boolean {
  const lower = fileName.toLowerCase()
  return RECORDING_AUDIO_EXTENSIONS.some((ext) => lower.endsWith(ext))
}

/** Return the matching `.json` sidecar path for a service recording audio file path. */
export function sidecarPathForRecording(audioPath: string): string {
  return audioPath.replace(/\.(?:m4a|ogg|opus|wav)$/i, '.json')
}

/** Default retention when settings omit values. */
export const DEFAULT_RECORDING_RETENTION_DAYS = 30
export const DEFAULT_RECORDING_MAX_GB = 10

export interface RecordingDiscontinuity {
  /** Sample index where the discontinuity was detected (0-based frames). */
  atSample: number
  reason: string
  detectedAt: string
}

export interface ServiceRecordingMetadata {
  version: typeof SERVICE_RECORDING_METADATA_VERSION
  recordingId: string
  fileName: string
  serviceRunId: string
  deviceId: string
  topology: AudioTopology
  sampleRate: number
  channelCount: number
  /** Encoding written to the recording file body (`pcm_s16le` for legacy WAV, `aac` for `.m4a`, `opus` for `.ogg`/`.opus`). */
  sampleFormat: RecordingSampleFormat
  /** Optional container format (e.g. `m4a`, `ogg`, `wav`). */
  container?: 'm4a' | 'ogg' | 'opus' | 'wav'
  /** Optional codec name (e.g. `aac`, `opus`, `pcm_s16le`). */
  codec?: string
  /** Optional target bitrate in kbps for compressed formats. */
  bitrateKbps?: number
  /** True if recording terminated without clean finalization. */
  incomplete?: boolean
  /** Total interleaved frames written (per channel sample count). */
  sampleCount: number
  /** Service-time µs at recording start (sample 0 anchor). */
  serviceTimeOriginUs: number
  clockMappingSegmentIds: string[]
  discontinuities: RecordingDiscontinuity[]
  createdAt: string
  finalizedAt: string | null
  /** Bytes of the WAV file when known (finalized). */
  byteLength: number | null
}

export const recordingDiscontinuitySchema = z.object({
  atSample: z.number().int().nonnegative(),
  reason: z.string().min(1),
  detectedAt: z.string().min(1)
})

export const serviceRecordingMetadataSchema = z.object({
  version: z.literal(SERVICE_RECORDING_METADATA_VERSION),
  recordingId: z.string().min(1),
  fileName: z.string().min(1),
  serviceRunId: z.string().min(1),
  deviceId: z.string().min(1),
  topology: audioTopologySchema,
  sampleRate: z.number().positive(),
  channelCount: z.number().int().positive(),
  sampleFormat: z.enum(RECORDING_SAMPLE_FORMATS),
  container: z.enum(['m4a', 'ogg', 'opus', 'wav']).optional(),
  codec: z.string().min(1).optional(),
  bitrateKbps: z.number().positive().optional(),
  incomplete: z.boolean().optional(),
  sampleCount: z.number().int().nonnegative(),
  serviceTimeOriginUs: z.number().int().nonnegative(),
  clockMappingSegmentIds: z.array(z.string().min(1)),
  discontinuities: z.array(recordingDiscontinuitySchema),
  createdAt: z.string().min(1),
  finalizedAt: z.string().nullable(),
  byteLength: z.number().int().nonnegative().nullable()
})

export interface StartServiceRecordingInput {
  serviceRunId: string
  deviceId: string
  topology: AudioTopology
  sampleRate: number
  channelCount: number
  /** Service-time µs at sample 0. */
  serviceTimeOriginUs: number
  /** Optional pre-created mapping segment id(s). */
  clockMappingSegmentIds?: string[]
}

export interface ServiceRecordingStatus {
  active: boolean
  recordingId: string | null
  fileName: string | null
  sampleCount: number
  channelCount: number
  sampleRate: number
  serviceRunId: string | null
  startedAt: string | null
}

export interface ServiceRecordingListItem {
  recordingId: string
  fileName: string
  wavPath: string
  metadataPath: string
  metadata: ServiceRecordingMetadata | null
  mtimeMs: number
  byteLength: number
}

export interface RecordingRetentionResult {
  deletedFiles: string[]
  freedBytes: number
  remainingBytes: number
  remainingCount: number
}

export interface RecordingWipeResult {
  deletedFiles: string[]
  freedBytes: number
}

export type TranscribeRecordingPhase =
  'decoding' | 'vad' | 'transcribing' | 'persisting' | 'rebuilding' | 'done' | 'error' | 'cancelled'

export interface TranscribeRecordingProgress {
  serviceRunId: string
  phase: TranscribeRecordingPhase
  completed: number
  total: number
  message?: string
}

export interface TranscribeRecordingResult {
  segmentCount: number
  cancelled: boolean
}

export const startServiceRecordingInputSchema = z.object({
  serviceRunId: z.string().min(1),
  deviceId: z.string().min(1),
  topology: audioTopologySchema,
  sampleRate: z.number().positive(),
  channelCount: z.number().int().positive(),
  serviceTimeOriginUs: z.number().int().nonnegative(),
  clockMappingSegmentIds: z.array(z.string().min(1)).optional()
})

/**
 * V1 records one physical input device only.
 * Rejects empty device ids and any attempt to pass multiple devices.
 */
export function assertSingleRecordingDevice(deviceId: string | string[]): string {
  if (Array.isArray(deviceId)) {
    if (deviceId.length === 0) {
      throw new Error('A recording device id is required.')
    }
    if (deviceId.length > 1) {
      throw new Error(
        'V1 records one physical input device only. Combining multiple devices is not supported.'
      )
    }
    const id = deviceId[0]?.trim()
    if (!id) throw new Error('A recording device id is required.')
    return id
  }
  const id = deviceId.trim()
  if (!id) throw new Error('A recording device id is required.')
  return id
}
