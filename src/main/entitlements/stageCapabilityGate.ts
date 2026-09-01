import { STAGE_MULTI_PROFILE_CAPABILITY } from '../../shared/stageProfiles'
import {
  CapabilityDeniedError,
  toIpcCapabilityError,
  type CapabilityExplanation
} from '../../shared/capabilities/enforce'
import { listOpenStageRouteIds } from '../windowManager'
import { requireCapabilityForLiveSession } from './capabilityGate'

/**
 * Core Free: at most one Stage route window open without multiProfile.
 * Call before opening a route that is not already open.
 * During an ACTIVE service run, sticky-allows multiProfile from the run freeze (VRS-188).
 */
export function assertStageMultiRouteAllowed(routeId: string): void {
  const openIds = listOpenStageRouteIds()
  if (openIds.includes(routeId)) return
  if (openIds.length < 1) return
  requireCapabilityForLiveSession(STAGE_MULTI_PROFILE_CAPABILITY)
}

export function stageMultiRouteDeniedResponse(err: unknown): {
  success: false
  error: {
    message: string
    code: string
    capability: CapabilityExplanation
  }
} | null {
  if (!(err instanceof CapabilityDeniedError)) return null
  return { success: false, error: toIpcCapabilityError(err.explanation) }
}
