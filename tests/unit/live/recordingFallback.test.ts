import { ensureServiceRunForFallback } from '../../../src/renderer/src/live/serviceEventInstrumentation'

const startRun = jest.fn()
const setFallbackNotice = jest.fn()
const hydrateOpenRun = jest.fn()

jest.mock('../../../src/renderer/src/stores/serviceEventStore', () => ({
  useServiceEventStore: {
    getState: () => ({
      openRun: null,
      planTitleHint: 'Sunday',
      planIdHint: 'plan-1',
      startRun,
      setFallbackNotice,
      hydrateOpenRun
    })
  }
}))

jest.mock('../../../src/renderer/src/stores/serviceFlowStore', () => ({
  useServiceFlowStore: {
    getState: () => ({})
  }
}))

describe('RECORDING fallback start', () => {
  beforeEach(() => {
    startRun.mockReset()
    setFallbackNotice.mockReset()
    hydrateOpenRun.mockReset()
    startRun.mockResolvedValue({ id: 'run-rec', status: 'ACTIVE' })
    hydrateOpenRun.mockResolvedValue(null)
  })

  it('ensureServiceRunForFallback(RECORDING) starts a run with RECORDING source', async () => {
    ensureServiceRunForFallback('RECORDING')
    // fire-and-forget; flush microtasks
    await Promise.resolve()
    await Promise.resolve()
    expect(startRun).toHaveBeenCalledWith(
      expect.objectContaining({
        startSource: 'RECORDING',
        title: 'Sunday'
      })
    )
  })
})
