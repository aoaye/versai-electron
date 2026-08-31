import {
  FreewheelController,
  type TimecodeObservation,
  absoluteFrameFromComponents
} from '../../../src/shared/timeCode'

function makeObservation(overrides: Partial<TimecodeObservation> = {}): TimecodeObservation {
  const components = overrides.components ?? {
    hours: 0,
    minutes: 0,
    seconds: 0,
    frames: 0,
    frameRate: 30 as const,
    dropFrame: false
  }
  const absoluteFrame = overrides.absoluteFrame ?? absoluteFrameFromComponents(components)
  return {
    provider: 'LTC',
    sourceId: 'test',
    arrivedAtWallMs: 0,
    components,
    absoluteFrame,
    quality: 1,
    wrappedDay: false,
    ...overrides
  }
}

describe('Freewheel controller', () => {
  it('drives SEEKING_LOCK → LOCKED after N valid frames', () => {
    const ctl = new FreewheelController({ freewheelMs: 2000 })
    ctl.connect()
    expect(ctl.getState()).toBe('SEEKING_LOCK')

    const events1 = ctl.ingest(makeObservation({ arrivedAtWallMs: 0, absoluteFrame: 0 }), true)
    expect(ctl.getState()).toBe('SEEKING_LOCK')
    expect(events1).toEqual([])

    const events2 = ctl.ingest(makeObservation({ arrivedAtWallMs: 33, absoluteFrame: 1 }), true)
    expect(ctl.getState()).toBe('LOCKED')
    expect(events2[0]?.kind).toBe('ENTER_LOCK')
  })

  it('transitions LOCKED → FREEWHEEL → LOST as time passes', () => {
    const ctl = new FreewheelController({ freewheelMs: 2000, staleAfterMs: 60 })
    ctl.connect()
    ctl.ingest(makeObservation({ arrivedAtWallMs: 0, absoluteFrame: 0 }), true)
    ctl.ingest(makeObservation({ arrivedAtWallMs: 33, absoluteFrame: 1 }), true)
    expect(ctl.getState()).toBe('LOCKED')

    let events = ctl.tick(50)
    expect(events).toEqual([])

    events = ctl.tick(200)
    expect(ctl.getState()).toBe('FREEWHEEL')
    expect(events[0]?.kind).toBe('ENTER_FREEWHEEL')

    events = ctl.tick(2200)
    expect(ctl.getState()).toBe('LOST')
    expect(events[0]?.kind).toBe('LOST')
  })

  it('preserves lastObservation when freewheelMs is updated mid-FREEWHEEL', () => {
    const ctl = new FreewheelController({ freewheelMs: 5000, staleAfterMs: 60 })
    ctl.connect()
    ctl.ingest(makeObservation({ arrivedAtWallMs: 0, absoluteFrame: 0 }), true)
    ctl.ingest(makeObservation({ arrivedAtWallMs: 33, absoluteFrame: 1 }), true)
    ctl.tick(200)
    expect(ctl.getState()).toBe('FREEWHEEL')
    ctl.setFreewheelMs(500)
    // With a shorter budget, aging past 60+500 from last frame at t=33 → LOST by t=700.
    const events = ctl.tick(700)
    expect(ctl.getState()).toBe('LOST')
    expect(events[0]?.kind).toBe('LOST')
  })

  it('re-enters LOCKED after freewheel without re-emitting ENTER_LOCK', () => {
    const ctl = new FreewheelController({ freewheelMs: 2000, staleAfterMs: 60 })
    ctl.connect()
    ctl.ingest(makeObservation({ arrivedAtWallMs: 0, absoluteFrame: 0 }), true)
    ctl.ingest(makeObservation({ arrivedAtWallMs: 33, absoluteFrame: 1 }), true)
    ctl.tick(200)
    expect(ctl.getState()).toBe('FREEWHEEL')

    const events = ctl.ingest(makeObservation({ arrivedAtWallMs: 300, absoluteFrame: 10 }), true)
    expect(ctl.getState()).toBe('LOCKED')
    // Recovery from FREEWHEEL must not surface ENTER_LOCK — mapping consumers
    // would incorrectly close/reopen the open segment. RECOVER_LOCK is the
    // state-only signal for that case.
    expect(events.some((e) => e.kind === 'ENTER_LOCK')).toBe(false)
    expect(events.some((e) => e.kind === 'RECOVER_LOCK')).toBe(true)
  })

  it('re-enters SEEKING_LOCK from INVALID when a valid frame returns', () => {
    const ctl = new FreewheelController({ freewheelMs: 2000, staleAfterMs: 60 })
    ctl.connect()
    ctl.ingest(makeObservation({ arrivedAtWallMs: 0, absoluteFrame: 0 }), true)
    ctl.ingest(makeObservation({ arrivedAtWallMs: 33, absoluteFrame: 1 }), true)
    ctl.recordError({
      provider: 'LTC',
      sourceId: 'test',
      code: 'MALFORMED_LTC',
      message: 'bad',
      arrivedAtWallMs: 50
    })
    expect(ctl.getState()).toBe('INVALID')

    ctl.ingest(makeObservation({ arrivedAtWallMs: 100, absoluteFrame: 5 }), true)
    // First valid frame after INVALID resets seeking; a second consecutive
    // frame re-establishes LOCK.
    expect(ctl.getState()).toBe('SEEKING_LOCK')
    ctl.ingest(makeObservation({ arrivedAtWallMs: 133, absoluteFrame: 6 }), true)
    expect(ctl.getState()).toBe('LOCKED')
  })

  it('disable while INVALID still emits LOST so mapping can close', () => {
    const ctl = new FreewheelController({ freewheelMs: 2000, staleAfterMs: 60 })
    ctl.connect()
    ctl.ingest(makeObservation({ arrivedAtWallMs: 0, absoluteFrame: 0 }), true)
    ctl.ingest(makeObservation({ arrivedAtWallMs: 33, absoluteFrame: 1 }), true)
    ctl.recordError({
      provider: 'LTC',
      sourceId: 'test',
      code: 'MALFORMED_LTC',
      message: 'bad',
      arrivedAtWallMs: 50
    })
    expect(ctl.getState()).toBe('INVALID')
    const event = ctl.disable(120)
    expect(event?.kind).toBe('LOST')
    expect(ctl.getState()).toBe('DISABLED')
  })

  it('flags rate mismatches without emitting a lock', () => {
    const ctl = new FreewheelController({ freewheelMs: 2000 })
    ctl.connect()
    const events = ctl.ingest(makeObservation(), false)
    expect(ctl.getState()).toBe('MISMATCHED')
    expect(events[0]?.kind).toBe('RATE_MISMATCH')
  })

  it('records malformed frames without transitioning to LOST directly', () => {
    const ctl = new FreewheelController({ freewheelMs: 2000 })
    ctl.connect()
    ctl.ingest(makeObservation({ arrivedAtWallMs: 0, absoluteFrame: 0 }), true)
    ctl.ingest(makeObservation({ arrivedAtWallMs: 33, absoluteFrame: 1 }), true)
    const event = ctl.recordError({
      provider: 'LTC',
      sourceId: 'test',
      code: 'MALFORMED_LTC',
      message: 'test',
      arrivedAtWallMs: 100
    })
    expect(event.kind).toBe('INVALID')
    expect(ctl.getState()).toBe('INVALID')
    const snap = ctl.getSnapshot(100)
    expect(snap.malformedCount).toBe(1)
  })

  it('reports LOST when disconnected while locked', () => {
    const ctl = new FreewheelController({ freewheelMs: 2000 })
    ctl.connect()
    ctl.ingest(makeObservation({ arrivedAtWallMs: 0, absoluteFrame: 0 }), true)
    ctl.ingest(makeObservation({ arrivedAtWallMs: 33, absoluteFrame: 1 }), true)
    const event = ctl.disconnect()
    expect(event?.kind).toBe('LOST')
    expect(ctl.getState()).toBe('DISCONNECTED')
  })

  it('detects a discontinuity when the frame counter jumps by seconds', () => {
    const ctl = new FreewheelController({ freewheelMs: 2000 })
    ctl.connect()
    ctl.ingest(makeObservation({ arrivedAtWallMs: 0, absoluteFrame: 0 }), true)
    ctl.ingest(makeObservation({ arrivedAtWallMs: 33, absoluteFrame: 1 }), true)
    const events = ctl.ingest(makeObservation({ arrivedAtWallMs: 66, absoluteFrame: 500 }), true)
    expect(events.some((e) => e.kind === 'DISCONTINUITY')).toBe(true)
    const snap = ctl.getSnapshot(66)
    expect(snap.discontinuityCount).toBe(1)
  })
})
