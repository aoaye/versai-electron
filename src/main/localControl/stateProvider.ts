import type { ProductionStateSnapshot } from '../../shared/productionControl/types'

/** Injectable snapshot source — Live wiring lands with later executor work. */
export type ProductionStateProvider = () => ProductionStateSnapshot

export function emptyProductionStateSnapshot(atMs = Date.now()): ProductionStateSnapshot {
  return {
    atMs,
    serviceRunId: null,
    liveItemId: null,
    liveSlideId: null,
    previewItemId: null,
    previewSlideId: null,
    outputMode: 'clear',
    agendaItemIds: [],
    slideIdsByItem: {},
    sectionIds: [],
    timerIds: [],
    outputIds: [],
    capabilityAllowed: {
      'core.live.clear': true,
      'core.live.blackout': true,
      'core.live.logo': true,
      'core.live.freeze': true,
      'core.live.manual_navigation': true
    },
    automationAvailable: true,
    serviceTimeUs: null,
    lightingArmed: false,
    lightingPhase: 'disabled',
    lightingLastError: null,
    cueArmed: false,
    cuePhase: 'disabled',
    cueLastError: null
  }
}

let provider: ProductionStateProvider = () => emptyProductionStateSnapshot()

export function setProductionStateProvider(next: ProductionStateProvider): void {
  provider = next
}

export function getProductionStateSnapshot(): ProductionStateSnapshot {
  return provider()
}
