/** VRS-067 — renderer boot timing (operator-ready vs deferred work). */

export type StartupMark =
  | 'signal_ready_ms'
  | 'operator_ready_ms'
  | 'last_project_ms'
  | 'boot_settings_ms'

export type StartupTiming = {
  /** Elapsed ms since boot origin for a named mark. */
  mark: (name: StartupMark) => number
  /** Read a previously recorded mark, if any. */
  get: (name: StartupMark) => number | undefined
  /** All recorded marks. */
  marks: Readonly<Partial<Record<StartupMark, number>>>
  /** Origin timestamp (performance.now()-compatible). */
  t0: number
}

/**
 * Create a boot clock. Prefer a single module-level instance so signalReady,
 * settings load, and last-project share the same origin.
 */
export function createStartupTiming(now: () => number = () => performance.now()): StartupTiming {
  const t0 = now()
  const marks: Partial<Record<StartupMark, number>> = {}
  return {
    t0,
    marks,
    mark(name) {
      const ms = Math.round(now() - t0)
      marks[name] = ms
      return ms
    },
    get(name) {
      return marks[name]
    }
  }
}

/**
 * Ordering invariant: splash/signalReady must not wait on last-project open.
 * Used by unit tests; runtime still schedules signalReady independently in App.
 */
export function isSignalReadyBeforeLastProject(order: StartupMark[]): boolean {
  const signalIdx = order.indexOf('signal_ready_ms')
  const lastIdx = order.indexOf('last_project_ms')
  if (signalIdx < 0) return false
  if (lastIdx < 0) return true
  return signalIdx < lastIdx
}
