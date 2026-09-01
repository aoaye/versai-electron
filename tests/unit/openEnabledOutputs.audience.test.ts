import { openEnabledOutputWindows } from '../../src/renderer/src/outputs/openEnabledOutputs'
import { PRIMARY_STAGE_ROUTE_ID } from '../../src/shared/stageRoutes'

describe('openEnabledOutputWindows Audience assignment (VRS-182)', () => {
  const openWindow = jest.fn()

  beforeEach(() => {
    openWindow.mockReset()
    ;(global as unknown as { window: unknown }).window = {
      api: {
        audience: { openWindow },
        stage: undefined,
        stream: undefined,
        display: { getScreens: async () => ({ success: true, data: [] }) }
      }
    }
  })

  it('does not open Audience when displayId is unset', async () => {
    await openEnabledOutputWindows({
      audience: {
        id: 'audience',
        enabled: true,
        displayId: undefined,
        backgroundMode: 'opaque'
      },
      stage: { id: 'stage', enabled: false, backgroundMode: 'opaque' },
      stream: { id: 'stream', enabled: false, backgroundMode: 'opaque' }
    })
    expect(openWindow).not.toHaveBeenCalled()
  })

  it('opens Audience when displayId is assigned', async () => {
    await openEnabledOutputWindows({
      audience: {
        id: 'audience',
        enabled: true,
        displayId: 42,
        backgroundMode: 'opaque'
      },
      stage: { id: 'stage', enabled: false, backgroundMode: 'opaque' },
      stream: { id: 'stream', enabled: false, backgroundMode: 'opaque' }
    })
    expect(openWindow).toHaveBeenCalledWith(42)
  })

  it('ignores PRIMARY route placeholder when stage disabled', async () => {
    await openEnabledOutputWindows(
      {
        audience: { id: 'audience', enabled: false, backgroundMode: 'opaque' },
        stage: {
          id: 'stage',
          enabled: false,
          displayId: 1,
          backgroundMode: 'opaque'
        },
        stream: { id: 'stream', enabled: false, backgroundMode: 'opaque' }
      },
      { stageRoutes: { formatVersion: 1, routes: [{ id: PRIMARY_STAGE_ROUTE_ID }] } as never }
    )
    expect(openWindow).not.toHaveBeenCalled()
  })
})
