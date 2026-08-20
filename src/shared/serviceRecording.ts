/** Optional local service recording contract (VRS-141). */

import { z } from 'zod'
import { audioTopologySchema, type AudioTopology } from './audioTopology'

export const SERVICE_RECORDING_METADATA_VERSION = 1 as const

export const RECORDING_DIR_NAME = 'recordings'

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
  /** Interleaved PCM encoding written to the WAV body. */
  sampleFormat: 'pcm_s16le'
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
  sampleFormat: z.literal('pcm_s16le'),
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
