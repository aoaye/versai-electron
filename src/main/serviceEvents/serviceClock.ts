/**
 * Re-export the repository-owned service clock for main-process callers.
 * VRS-174 will add mapping segments without replacing this integer start_ms owner.
 */
export {
  clearServiceClock,
  getServiceClockStartMs,
  getServiceClockStartedAt,
  setServiceClockStartedAt
} from '../../db/serviceClock'
