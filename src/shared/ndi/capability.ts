export { NDI_INTEGRATION_CAPABILITY } from './types'

/**
 * Start NDI only when the commercial capability is present.
 * Soft until VRS-187: product path passes `true`; helpers still refuse when false.
 */
export function isNdiStartAllowed(hasCapability: boolean): boolean {
  return hasCapability === true
}
