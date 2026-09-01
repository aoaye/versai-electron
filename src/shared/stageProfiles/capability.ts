export { STAGE_MULTI_PROFILE_CAPABILITY, STAGE_PROFILE_FORMAT_VERSION } from './types'

/**
 * Core Free: one active Stage profile. Simultaneous multi-active requires
 * {@link STAGE_MULTI_PROFILE_CAPABILITY} (enforcement → VRS-187; windows → VRS-177).
 */
export function isMultiProfileActivationAllowed(hasCapability: boolean): boolean {
  return hasCapability === true
}
