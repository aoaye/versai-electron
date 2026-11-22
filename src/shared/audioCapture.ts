/** Live capture constants and IPC/shared types (VRS-135). */

import type { AudioTopologySummary } from './audioTopology'

export const AUDIO_SAMPLE_RATE = 16_000
export const AUDIO_QUEUE_CAPACITY_MS = 2_000
export const AUDIO_QUEUE_CAPACITY_SAMPLES = (AUDIO_SAMPLE_RATE * AUDIO_QUEUE_CAPACITY_MS) / 1000
/** Reject a single IPC frame larger than one second of PCM16. */
export const AUDIO_MAX_FRAME_SAMPLES = AUDIO_SAMPLE_RATE
export const AUDIO_FRAME_TARGET_SAMPLES = Math.round(AUDIO_SAMPLE_RATE * 0.02)
/** Sentinel for “system default” in the device picker; must not collide with Chromium ids. */
export const SYSTEM_DEFAULT_AUDIO_DEVICE_ID = '__system_default__'

export interface AudioDeviceInfo {
  deviceId: string
  label: string
  groupId: string
  /** Optional multichannel summary from inspectDeviceTopology (VRS-180). */
  topology?: AudioTopologySummary | null
}

export interface AudioCaptureStats {
  queueLength: number
  capacity: number
  droppedFrames: number
  consumerPaused: boolean
}

export type AudioPcm16Frame = Int16Array

export type InputChannelMode = 'mono-mix' | 'left-only' | 'right-only'

export const DEFAULT_INPUT_CHANNEL_MODE: InputChannelMode = 'mono-mix'

export function normalizeInputChannelMode(value: unknown): InputChannelMode {
  if (value === 'left-only' || value === 'right-only') return value
  return DEFAULT_INPUT_CHANNEL_MODE
}
