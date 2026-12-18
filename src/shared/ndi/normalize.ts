import type { NdiOutputSettings } from './types'

export const DEFAULT_NDI_SOURCE_NAME = 'VersAI Stream'

export function defaultNdiOutputSettings(
  overrides?: Partial<NdiOutputSettings>
): NdiOutputSettings {
  return normalizeNdiOutputSettings({
    enabled: false,
    sourceName: DEFAULT_NDI_SOURCE_NAME,
    width: 1920,
    height: 1080,
    fps: 30,
    transparent: true,
    colorRange: 'full',
    audioSource: 'silence',
    startOnEnable: true,
    ...overrides
  })
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.round(n)))
}

function cleanSourceName(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_NDI_SOURCE_NAME
  const trimmed = raw.trim().slice(0, 64)
  return trimmed.length > 0 ? trimmed : DEFAULT_NDI_SOURCE_NAME
}

/**
 * Coerce persisted / partial NDI settings. Invalid shapes never throw —
 * saved profiles remain readable after entitlement or schema drift.
 */
export function normalizeNdiOutputSettings(raw: unknown): NdiOutputSettings {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const fpsRaw = clampInt(o.fps, 1, 60, 30)
  const fps = fpsRaw >= 50 ? 60 : fpsRaw >= 25 ? 30 : fpsRaw >= 15 ? 24 : 15
  return {
    enabled: o.enabled === true,
    sourceName: cleanSourceName(o.sourceName),
    width: clampInt(o.width, 320, 3840, 1920),
    height: clampInt(o.height, 180, 2160, 1080),
    fps,
    transparent: o.transparent !== false,
    // HB SDR BGRA is full-range; `limited` is accepted for persistence but coerced to full.
    colorRange: 'full',
    // The sender currently provides only a silent audio clock.
    audioSource: 'silence',
    startOnEnable: o.startOnEnable !== false
  }
}
