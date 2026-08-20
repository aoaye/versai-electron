import {
  clearServiceClock,
  getServiceClockSnapshot,
  getServiceClockStartedAt,
  nowServiceMs,
  nowServiceUs,
  setServiceClockPerfNow,
  startServiceClock
} from '../../../src/db/serviceClock'

describe('serviceClock (performance.now owner)', () => {
  afterEach(() => {
    clearServiceClock()
    setServiceClockPerfNow(null)
  })

  it('starts at zero and advances with performance.now only', () => {
    let perf = 1_000
    setServiceClockPerfNow(() => perf)
    startServiceClock('run-1', 1_700_000_000_000)

    expect(nowServiceUs()).toBe(0)
    expect(nowServiceMs()).toBe(0)

    perf += 1_500.25
    expect(nowServiceUs()).toBe(1_500_250)
    expect(nowServiceMs()).toBe(1_500)
  })

  it('ignores Date.now / wall jumps while following performance.now', () => {
    let perf = 5_000
    const realDateNow = Date.now
    let wall = 1_700_000_000_000
    Date.now = () => wall
    setServiceClockPerfNow(() => perf)
    startServiceClock('run-wall', wall)

    const before = nowServiceUs()
    wall += 3_600_000 // OS clock jumps +1h
    expect(nowServiceUs()).toBe(before)

    perf += 250
    expect(nowServiceUs()).toBe(before! + 250_000)
    Date.now = realDateNow
  })

  it('clears on stop and does not resume a monotonic counter', () => {
    let perf = 10
    setServiceClockPerfNow(() => perf)
    startServiceClock('run-a', 100)
    perf += 5_000
    expect(nowServiceMs()).toBe(5_000)

    clearServiceClock()
    expect(nowServiceUs()).toBeNull()
    expect(getServiceClockStartedAt()).toBeNull()
    expect(getServiceClockSnapshot().active).toBe(false)

    perf += 50_000
    startServiceClock('run-b', 200)
    expect(nowServiceUs()).toBe(0)
    expect(getServiceClockSnapshot().runId).toBe('run-b')
  })
})
