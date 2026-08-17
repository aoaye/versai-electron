/**
 * LiveRenderer duration math (ms → seconds, cut → 0). Values ≤ 10 are treated as
 * already-seconds. Production does not clamp negatives.
 */
export function resolveTransitionDurationSec(
  activeLiveSlide: { transition?: string; transitionDuration?: number } | undefined,
  defaultTransition: 'cut' | 'fade' | 'dissolve',
  defaultTransitionDuration: number
): number {
  const activeLiveTransition = activeLiveSlide?.transition || defaultTransition
  const rawDurationMs = activeLiveSlide?.transitionDuration ?? defaultTransitionDuration
  const transitionSec = rawDurationMs > 10 ? rawDurationMs / 1000 : rawDurationMs
  return activeLiveTransition === 'cut' ? 0 : transitionSec
}
