export { AUDIO_ROUTING_MULTICHANNEL_CAPABILITY } from './types'

/**
 * Activate multichannel routing only when the commercial capability is present.
 * Soft until VRS-187: product path passes `true`; helpers still refuse when false.
 */
export function isAudioRoutingActivationAllowed(hasCapability: boolean): boolean {
  return hasCapability === true
}
