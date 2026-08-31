import { create } from 'zustand'
import type { ServiceClockSnapshot, TimeCodeProviderDiagnostics } from '../../../shared'

/**
 * Diagnostics store for the read-only Time Code panel (VRS-175).
 *
 * The store never advances slides, seeks media, or writes to any presentation
 * store — it only mirrors provider snapshots so operators can validate that
 * SMPTE LTC and MIDI Time Code feeds are healthy.
 */

const initialProviderState = (
  kind: TimeCodeProviderDiagnostics['provider']
): TimeCodeProviderDiagnostics => ({
  provider: kind,
  sourceId: null,
  state: 'DISABLED',
  lastObservation: null,
  lastErrorCode: null,
  lastErrorMessage: null,
  framesSinceLock: 0,
  malformedCount: 0,
  discontinuityCount: 0,
  detectedFrameRateKey: undefined,
  expectedFrameRateKey: 'auto',
  freewheelMs: 2000,
  userOffsetUs: 0,
  lastFrameAgeMs: 0,
  measuredRate: null,
  driftPpm: null
})

export interface TimeCodeDiagnosticsState {
  ltc: TimeCodeProviderDiagnostics
  mtc: TimeCodeProviderDiagnostics
  serviceClock: ServiceClockSnapshot | null
  setLtc: (snapshot: TimeCodeProviderDiagnostics) => void
  setMtc: (snapshot: TimeCodeProviderDiagnostics) => void
  setServiceClock: (snapshot: ServiceClockSnapshot | null) => void
  resetProvider: (kind: TimeCodeProviderDiagnostics['provider']) => void
}

export const useTimeCodeDiagnosticsStore = create<TimeCodeDiagnosticsState>((set) => ({
  ltc: initialProviderState('LTC'),
  mtc: initialProviderState('MTC'),
  serviceClock: null,
  setLtc: (snapshot) => set({ ltc: snapshot }),
  setMtc: (snapshot) => set({ mtc: snapshot }),
  setServiceClock: (snapshot) => set({ serviceClock: snapshot }),
  resetProvider: (kind) =>
    set((state) =>
      kind === 'LTC'
        ? { ltc: initialProviderState('LTC') }
        : kind === 'MTC'
          ? { mtc: initialProviderState('MTC') }
          : state
    )
}))
