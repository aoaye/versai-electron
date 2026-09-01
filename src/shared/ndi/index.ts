export * from './types'
export * from './normalize'
export * from './capability'
export * from './frameQueue'
export * from './platform'
export * from './audioResample'

import type { NdiRuntimeDiagnostics, NdiStatusPhase } from './types'

/** Live claim is only honest when the sender has accepted at least one frame. */
export function resolveHonestNdiPhase(input: {
  desired: NdiStatusPhase
  diagnostics: Pick<
    NdiRuntimeDiagnostics,
    'framesAccepted' | 'runtimePresent' | 'platformSupported'
  >
}): NdiStatusPhase {
  const { desired, diagnostics } = input
  if (!diagnostics.platformSupported || !diagnostics.runtimePresent) {
    return 'unavailable'
  }
  if (desired === 'live' || desired === 'degraded') {
    if (diagnostics.framesAccepted < 1) return 'starting'
  }
  return desired
}
