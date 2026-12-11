import { VAD_DEFAULT_PREROLL_MS, type VadEvent } from '../audioVad'

/** In the capture clock, end/start edges can bracket a new ASR window's pre-roll.
 * Delayed delivery of a final or a renderer tick is never acoustic evidence.
 */
export function precedingSpeechGapMs(
  events: readonly VadEvent[],
  windowStartMs: number
): number | undefined {
  for (let i = events.length - 1; i > 0; i--) {
    const start = events[i]
    const end = events[i - 1]
    if (start.type !== 'speechStart' || end.type !== 'speechEnd') continue
    if (end.reason === 'reset' || end.reason === 'disabled') continue
    if (
      start.audioTimeMs < windowStartMs - 150 ||
      start.audioTimeMs > windowStartMs + VAD_DEFAULT_PREROLL_MS + 80
    )
      continue
    return Math.max(0, start.audioTimeMs - end.audioTimeMs)
  }
  return undefined
}
