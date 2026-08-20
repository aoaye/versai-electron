/**
 * Re-export the repository-owned service clock for main-process callers (VRS-174).
 */
export {
  assertActiveServiceMs,
  clearServiceClock,
  getActiveServiceRunId,
  getServiceClockSnapshot,
  getServiceClockStartMs,
  getServiceClockStartedAt,
  nowServiceMs,
  nowServiceUs,
  setServiceClockPerfNow,
  setServiceClockStartedAt,
  startServiceClock,
  type ServiceClockSnapshot
} from '../../db/serviceClock'
