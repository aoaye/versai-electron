import type { NdiRuntimeDiagnostics } from './types'

export { NDI_INTEGRATION_CAPABILITY } from './types'

/**
 * Start NDI only when the commercial capability is present.
 * Soft until VRS-187: product path passes `true`; helpers still refuse when false.
 */
export function isNdiStartAllowed(hasCapability: boolean): boolean {
  return hasCapability === true
}

export type NdiAvailabilityReason =
  | 'ok'
  | 'platform_unsupported'
  | 'runtime_missing'
  | 'capability_denied'

export interface NdiAvailabilityGate {
  allowed: boolean
  reason: NdiAvailabilityReason
  message: string | null
}

/**
 * Separate NDI's independent gates (refinement 22):
 * 1. Platform support (Linux x64 only until Windows/macOS runners pass harness)
 * 2. Local sender runtime presence
 * 3. Commercial capability entitlement
 */
export function getNdiAvailabilityGate(
  hasCapability: boolean,
  diagnostics?: Pick<NdiRuntimeDiagnostics, 'platformSupported' | 'runtimePresent'> | null
): NdiAvailabilityGate {
  if (diagnostics?.platformSupported === false) {
    return {
      allowed: false,
      reason: 'platform_unsupported',
      message:
        'NDI network output is currently supported on Linux x64 only (Windows/macOS support pending).'
    }
  }
  if (diagnostics?.runtimePresent === false) {
    return {
      allowed: false,
      reason: 'runtime_missing',
      message: 'NDI sender runtime is not installed in this build.'
    }
  }
  if (!isNdiStartAllowed(hasCapability)) {
    return {
      allowed: false,
      reason: 'capability_denied',
      message: null
    }
  }
  return {
    allowed: true,
    reason: 'ok',
    message: null
  }
}
