import type { AudioRouteMapping, AudioSourceBusId } from './types'
import { AUDIO_SOURCE_BUSES } from './types'

export interface AppliedBusGains {
  /** Per hardware channel, sum of contributions from this bus (linear). */
  byHardware: Float32Array
}

/**
 * Build a gain matrix: for each source bus, linear gain into each HW channel.
 * Muted routes contribute 0. Multiple mappings to the same HW channel sum.
 */
export function buildBusGainMatrix(
  routes: readonly AudioRouteMapping[],
  hardwareChannelCount: number
): Record<AudioSourceBusId, AppliedBusGains> {
  const hw = Math.max(1, Math.floor(hardwareChannelCount))
  const result = {} as Record<AudioSourceBusId, AppliedBusGains>
  for (const bus of AUDIO_SOURCE_BUSES) {
    result[bus] = { byHardware: new Float32Array(hw) }
  }
  for (const route of routes) {
    if (route.muted) continue
    if (route.hardwareChannel < 0 || route.hardwareChannel >= hw) continue
    result[route.sourceBus].byHardware[route.hardwareChannel]! += route.gain
  }
  return result
}

/** True if any CLICK/CUE route writes into the same HW channel as MAIN_L/MAIN_R. */
export function clickSharesMainHardware(routes: readonly AudioRouteMapping[]): boolean {
  const mainHw = new Set<number>()
  for (const r of routes) {
    if ((r.sourceBus === 'MAIN_L' || r.sourceBus === 'MAIN_R') && !r.muted) {
      mainHw.add(r.hardwareChannel)
    }
  }
  for (const r of routes) {
    if ((r.sourceBus === 'CLICK' || r.sourceBus === 'CUE') && !r.muted) {
      if (mainHw.has(r.hardwareChannel)) return true
    }
  }
  return false
}
