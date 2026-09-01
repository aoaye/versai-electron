/**
 * Privacy-minimal usage observations (VRS-189).
 * Never include content, prompts, paths, hashes, or library identifiers.
 */

export type UsageObservationSource = 'authoritative' | 'cached' | 'estimated'

export interface UsageObservation {
  /** Opaque meter id (e.g. ai.remote). */
  meterId: string
  periodStartMs: number
  periodEndMs: number | null
  quantity: number
  unit: string
  limit: number | null
  source: UsageObservationSource
  observedAtMs: number
  freshUntilMs: number | null
}

/** Runtime guard: reject shapes that look like content leakage. */
export function assertUsageObservationSafe(observation: UsageObservation): void {
  const json = JSON.stringify(observation)
  if (
    /prompt|transcript|scripture|songTitle|filePath|mediaHash|libraryId/i.test(json) ||
    /"path"\s*:|"content"\s*:/i.test(json)
  ) {
    throw new Error('Usage observation must not contain content-derived fields')
  }
  if (!Number.isInteger(observation.quantity)) {
    throw new Error('Usage observation quantity must be an integer')
  }
}

export function isEstimatedUsage(observation: UsageObservation): boolean {
  return observation.source === 'estimated' || observation.source === 'cached'
}
