import { openEnabledOutputWindows } from '../../src/renderer/src/outputs/openEnabledOutputs'
import type { AppSettings } from '../../src/shared/types'

describe('openEnabledOutputWindows', () => {
  const audienceOpen = jest.fn().mockResolvedValue(undefined)
  const stageOpen = jest.fn().mockResolvedValue(undefined)
  const streamOpen = jest.fn().mockResolvedValue(undefined)
  const getScreens = jest.fn()

  beforeEach(() => {
    jest.clearAllMocks()
    ;(global as unknown as { window: unknown }).window = {
      api: {
        audience: { openWindow: audienceOpen },
        stage: { openWindow: stageOpen },
        stream: { openWindow: streamOpen },
        display: { getScreens }
      }
    }
  })

  it('opens only enabled roles', async () => {
    const outputs: NonNullable<AppSettings['outputs']> = {
      audience: {
        id: 'audience',
        enabled: true,
        displayId: 2,
        layout: 'full',
        backgroundMode: 'theme'
      },
      stage: {
        id: 'stage',
        enabled: false,
        displayId: 3,
        layout: 'full',
        backgroundMode: 'black'
      },
      stream: {
        id: 'stream',
        enabled: true,
        displayId: 4,
        layout: 'lower-third',
        backgroundMode: 'transparent'
      }
    }

    await openEnabledOutputWindows(outputs)

    expect(audienceOpen).toHaveBeenCalledWith(2)
    expect(stageOpen).not.toHaveBeenCalled()
    expect(streamOpen).toHaveBeenCalledWith(4, { transparent: true })
  })

  it('no-ops when outputs are missing (startup before settings)', async () => {
    await openEnabledOutputWindows(undefined)
    expect(audienceOpen).not.toHaveBeenCalled()
    expect(stageOpen).not.toHaveBeenCalled()
    expect(streamOpen).not.toHaveBeenCalled()
  })
})
