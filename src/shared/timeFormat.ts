export interface FormatDurationOptions {
  /** Pad minutes to 2 digits (e.g. `03:05` instead of `3:05`). Defaults to `false`. */
  padMinutes?: boolean
}

/**
 * Format a non-negative duration in seconds as `m:ss` (or `mm:ss` when `padMinutes: true`).
 * Non-finite or negative values clamp to `0:00` (or `00:00`).
 */
export function formatDurationSeconds(seconds: number, options?: FormatDurationOptions): string {
  const safeSeconds = Number.isFinite(seconds) && seconds > 0 ? seconds : 0
  const totalSec = Math.floor(safeSeconds)
  const mins = Math.floor(totalSec / 60)
  const secs = totalSec % 60
  const minsText = options?.padMinutes ? String(mins).padStart(2, '0') : String(mins)
  return `${minsText}:${String(secs).padStart(2, '0')}`
}

/**
 * Format a nullable media duration in seconds, returning `emptyPlaceholder` (default `''`)
 * when the duration is missing, non-finite, or `<= 0`.
 */
export function formatMediaDuration(
  seconds: number | null | undefined,
  emptyPlaceholder = '',
  options?: FormatDurationOptions
): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) {
    return emptyPlaceholder
  }
  return formatDurationSeconds(seconds, options)
}

/**
 * Format a countdown timer value in seconds, prefixing overtime (`seconds < 0`) with `+`.
 */
export function formatCountdownSeconds(seconds: number, options?: FormatDurationOptions): string {
  if (!Number.isFinite(seconds)) {
    return formatDurationSeconds(0, options)
  }
  const isNegative = seconds < 0
  const abs = Math.abs(seconds)
  return `${isNegative ? '+' : ''}${formatDurationSeconds(abs, options)}`
}

/**
 * Format elapsed milliseconds as `h:mm:ss` when `>= 1` hour, otherwise `m:ss` (or `mm:ss` when `padMinutes: true`).
 */
export function formatElapsedMs(ms: number, options?: FormatDurationOptions): string {
  const safeMs = Number.isFinite(ms) && ms > 0 ? ms : 0
  const totalSec = Math.floor(safeMs / 1000)
  const hours = Math.floor(totalSec / 3600)
  const mins = Math.floor((totalSec % 3600) / 60)
  const secs = totalSec % 60
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  }
  const minsText = options?.padMinutes ? String(mins).padStart(2, '0') : String(mins)
  return `${minsText}:${String(secs).padStart(2, '0')}`
}

/**
 * Format a service clock timestamp in microseconds as `m:ss`, or `'—'` when null/undefined/non-finite.
 */
export function formatServiceUs(us: number | null | undefined): string {
  if (us == null || !Number.isFinite(us)) return '—'
  const sec = Math.floor(us / 1_000_000)
  return formatDurationSeconds(sec)
}
