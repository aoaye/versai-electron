import { TimeCodeIngestController } from '../../../src/renderer/src/timeCode/timeCodeIngestController'
import { absoluteFrameFromComponents, type TimecodeObservation } from '../../../src/shared/timeCode'

/**
 * Controller-level tests (VRS-175 fixes).
 *
 * These import the production controller and drive it against a mock
 * `window.api.serviceClock` surface. They cover:
 *
 *  1. Segments are only appended once a run is active.
 *  2. LOST/DISCONNECTED closes the open segment.
 *  3. Freewheel → LOCKED recovery does NOT close / reopen.
 *  4. INVALID closes; a subsequent valid frame reopens after re-lock.
 *  5. The mutex prevents concurrent ingests from double-appending.
 */

type Snap = {
  success: true
  data: { active: boolean; runId: string | null; serviceUs: number | null }
}

const mockGetSnapshot = jest.fn<Promise<Snap>, []>()
const mockAppendMapping = jest.fn<Promise<{ success: true; data: { id: string } }>, [unknown]>()
const mockCloseMapping = jest.fn<Promise<{ success: true }>, [string, number]>()

beforeAll(() => {
  ;(global as unknown as { window: unknown }).window = {
    api: {
      serviceClock: {
        getSnapshot: (...args: unknown[]) =>
          mockGetSnapshot(...(args as [])) as unknown as Promise<Snap>,
        appendMapping: (input: unknown) => mockAppendMapping(input),
        closeMapping: (id: string, endUs: number) => mockCloseMapping(id, endUs)
      }
    }
  } as unknown as Window & typeof globalThis
})

function activeSnap(serviceUs: number = 0): Snap {
  return { success: true, data: { active: true, runId: 'run-1', serviceUs } }
}

function inactiveSnap(): Snap {
  return { success: true, data: { active: false, runId: null, serviceUs: null } }
}

let segmentCounter = 0
function nextSegmentId(): string {
  return `seg-${++segmentCounter}`
}

beforeEach(() => {
  segmentCounter = 0
  mockGetSnapshot.mockReset()
  mockAppendMapping.mockReset()
  mockCloseMapping.mockReset()
  mockAppendMapping.mockImplementation(async () => ({
    success: true,
    data: { id: nextSegmentId() }
  }))
  mockCloseMapping.mockImplementation(async () => ({ success: true }))
})

function makeObservation(overrides: Partial<TimecodeObservation> = {}): TimecodeObservation {
  const components = overrides.components ?? {
    hours: 0,
    minutes: 0,
    seconds: 0,
    frames: 0,
    frameRate: 30 as const,
    dropFrame: false
  }
  return {
    provider: 'LTC',
    sourceId: 'test',
    arrivedAtWallMs: 0,
    components,
    absoluteFrame: overrides.absoluteFrame ?? absoluteFrameFromComponents(components),
    quality: 1,
    wrappedDay: false,
    ...overrides
  }
}

function makeController(): TimeCodeIngestController {
  return new TimeCodeIngestController({
    provider: 'LTC',
    freewheelMs: 2000,
    userOffsetUs: 0,
    expectedFrameRateKey: 'auto'
  })
}

describe('TimeCodeIngestController', () => {
  it('does not append while no service run is active', async () => {
    mockGetSnapshot.mockResolvedValue(inactiveSnap())
    const controller = makeController()
    await controller.ingest(makeObservation({ arrivedAtWallMs: 0, absoluteFrame: 0 }))
    await controller.ingest(makeObservation({ arrivedAtWallMs: 33, absoluteFrame: 1 }))
    expect(mockAppendMapping).not.toHaveBeenCalled()
  })

  it('appends exactly one segment when the run activates during LOCKED', async () => {
    mockGetSnapshot.mockResolvedValue(activeSnap(1_000_000))
    const controller = makeController()
    await controller.ingest(makeObservation({ arrivedAtWallMs: 0, absoluteFrame: 0 }))
    await controller.ingest(makeObservation({ arrivedAtWallMs: 33, absoluteFrame: 1 }))
    expect(mockAppendMapping).toHaveBeenCalledTimes(1)
  })

  it('closes the open segment on LOST via disconnect', async () => {
    mockGetSnapshot.mockResolvedValue(activeSnap(2_000_000))
    const controller = makeController()
    await controller.ingest(makeObservation({ arrivedAtWallMs: 0, absoluteFrame: 0 }))
    await controller.ingest(makeObservation({ arrivedAtWallMs: 33, absoluteFrame: 1 }))
    expect(mockAppendMapping).toHaveBeenCalledTimes(1)
    await controller.markDisconnected()
    expect(mockCloseMapping).toHaveBeenCalledTimes(1)
    expect(mockCloseMapping.mock.calls[0][0]).toBe('seg-1')
  })

  it('does not close the segment on FREEWHEEL → LOCKED recovery', async () => {
    mockGetSnapshot.mockResolvedValue(activeSnap(3_000_000))
    const controller = makeController()
    await controller.ingest(makeObservation({ arrivedAtWallMs: 0, absoluteFrame: 0 }))
    await controller.ingest(makeObservation({ arrivedAtWallMs: 33, absoluteFrame: 1 }))
    expect(mockAppendMapping).toHaveBeenCalledTimes(1)
    // Drive the internal tick past the stale window so the FSM enters
    // FREEWHEEL (ENTER_FREEWHEEL is mapping-neutral). We access `tick`
    // directly because the controller schedules it via setInterval which is
    // hard to steer deterministically in tests.
    await (controller as unknown as { tick: (n: number) => Promise<void> }).tick(300)
    // A fresh valid frame now drives FSM back to LOCKED. Under the fix, the
    // FSM emits RECOVER_LOCK (not ENTER_LOCK), which the controller ignores
    // for mapping so the open segment stays open.
    await controller.ingest(makeObservation({ arrivedAtWallMs: 400, absoluteFrame: 12 }))
    expect(mockCloseMapping).not.toHaveBeenCalled()
    expect(mockAppendMapping).toHaveBeenCalledTimes(1)
  })

  it('closes on INVALID and reopens after a fresh lock', async () => {
    mockGetSnapshot.mockResolvedValue(activeSnap(4_000_000))
    const controller = makeController()
    await controller.ingest(makeObservation({ arrivedAtWallMs: 0, absoluteFrame: 0 }))
    await controller.ingest(makeObservation({ arrivedAtWallMs: 33, absoluteFrame: 1 }))
    expect(mockAppendMapping).toHaveBeenCalledTimes(1)

    await controller.recordError({
      provider: 'LTC',
      sourceId: 'test',
      code: 'MALFORMED_LTC',
      message: 'bad',
      arrivedAtWallMs: 50
    })
    // INVALID triggers immediate close so continuity is not implied.
    expect(mockCloseMapping).toHaveBeenCalledTimes(1)

    // Two more valid frames re-establish a lock; controller must append again.
    await controller.ingest(makeObservation({ arrivedAtWallMs: 100, absoluteFrame: 5 }))
    await controller.ingest(makeObservation({ arrivedAtWallMs: 133, absoluteFrame: 6 }))
    expect(mockAppendMapping).toHaveBeenCalledTimes(2)
  })

  it('serializes concurrent ingests so lock only appends once', async () => {
    mockGetSnapshot.mockResolvedValue(activeSnap(5_000_000))
    // Delay the first appendMapping so a concurrent path could race in and
    // double-append if applyTransition were not serialized. The mutex must
    // hold the second path behind the first until `this.open` is set.
    let resolveFirst: (value: { success: true; data: { id: string } }) => void = () => {}
    const firstAppend = new Promise<{ success: true; data: { id: string } }>((resolve) => {
      resolveFirst = resolve
    })
    mockAppendMapping.mockImplementationOnce(() => firstAppend)
    const controller = makeController()
    const first = controller.ingest(makeObservation({ arrivedAtWallMs: 0, absoluteFrame: 0 }))
    const second = controller.ingest(makeObservation({ arrivedAtWallMs: 33, absoluteFrame: 1 }))
    // Fire the "lock-before-run" tick path while the first append is still
    // pending — without the mutex this would call handleEnterLock a second
    // time with `this.open` still null.
    const tickPromise = (controller as unknown as { tick: (n: number) => Promise<void> }).tick(40)
    resolveFirst({ success: true, data: { id: nextSegmentId() } })
    await Promise.all([first, second, tickPromise])
    expect(mockAppendMapping).toHaveBeenCalledTimes(1)
  })

  it('closes the open segment on disable', async () => {
    mockGetSnapshot.mockResolvedValue(activeSnap(6_000_000))
    const controller = makeController()
    await controller.ingest(makeObservation({ arrivedAtWallMs: 0, absoluteFrame: 0 }))
    await controller.ingest(makeObservation({ arrivedAtWallMs: 33, absoluteFrame: 1 }))
    expect(mockAppendMapping).toHaveBeenCalledTimes(1)
    await controller.disable()
    expect(mockCloseMapping).toHaveBeenCalledTimes(1)
  })
})
