import { act, renderHook } from '@testing-library/react'
import { useDisplayHotplug } from '../../../src/renderer/src/outputs/useDisplayHotplug'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import { defaultStageRouteLibrary } from '../../../src/shared/stageRoutes'
import type { DisplayInfo } from '../../../src/shared/types'

const bounds = { x: 0, y: 0, width: 1920, height: 1080 }

function display(id: number, isPrimary: boolean, label: string): DisplayInfo {
  return { id, label, bounds, isPrimary }
}

function primaryRouteLibrary(
  displayId: number,
  enabled = true
): ReturnType<typeof defaultStageRouteLibrary> {
  const library = defaultStageRouteLibrary('builtin:stage-confidence')
  return {
    ...library,
    routes: library.routes.map((route) =>
      route.id === 'route:primary'
        ? { ...route, displayId, enabled, bindingStatus: 'available' as const }
        : route
    )
  }
}

describe('useDisplayHotplug', () => {
  let displaysChanged: ((displays: DisplayInfo[]) => void) | undefined
  const getScreens = jest.fn()
  const closeStage = jest.fn()
  const closeRouteWindow = jest.fn()
  const closeStream = jest.fn()
  const openAudience = jest.fn()

  beforeEach(() => {
    jest.clearAllMocks()
    displaysChanged = undefined
    getScreens.mockResolvedValue({
      success: true,
      data: [display(1, true, 'Built-in')]
    })
    window.api = {
      display: {
        getScreens,
        onDisplaysChanged: (cb: (displays: DisplayInfo[]) => void) => {
          displaysChanged = cb
          return jest.fn()
        }
      },
      stage: { closeWindow: closeStage, closeRouteWindow },
      stream: { closeWindow: closeStream },
      audience: { openWindow: openAudience }
    } as unknown as typeof window.api

    act(() => {
      useSettingsStore.setState({
        stageRoutes: primaryRouteLibrary(2),
        outputs: {
          audience: {
            id: 'audience',
            enabled: true,
            displayId: 1,
            backgroundMode: 'theme'
          },
          stage: {
            id: 'stage',
            enabled: true,
            displayId: 2,
            backgroundMode: 'black'
          },
          stream: {
            id: 'stream',
            enabled: true,
            displayId: 3,
            backgroundMode: 'black'
          }
        }
      })
    })
  })

  it('fills screens on mount and reassigns audience to a new external', async () => {
    const onScreens = jest.fn()
    const toast = jest.fn()
    const updateSettings = jest.fn().mockResolvedValue(undefined)
    act(() => {
      useSettingsStore.setState({ updateSettings })
    })

    renderHook(() => useDisplayHotplug({ isSettingsOpen: false, onScreens, toast }))

    await act(async () => {
      await Promise.resolve()
    })
    expect(onScreens).toHaveBeenCalledWith([display(1, true, 'Built-in')])

    await act(async () => {
      displaysChanged?.([display(1, true, 'Built-in'), display(4, false, 'HDMI')])
      await Promise.resolve()
    })

    expect(toast).toHaveBeenCalledWith('Audience moved to HDMI', 'success')
    expect(updateSettings).toHaveBeenCalled()
    expect(openAudience).toHaveBeenCalledWith(4)
  })

  it('marks stage disconnected (retains binding), disables stream, and windows audience when assignments are lost', async () => {
    const onScreens = jest.fn()
    const toast = jest.fn()
    const updateSettings = jest.fn().mockResolvedValue(undefined)
    act(() => {
      useSettingsStore.setState({
        updateSettings,
        stageRoutes: primaryRouteLibrary(2),
        outputs: {
          audience: {
            id: 'audience',
            enabled: true,
            displayId: 9,
            backgroundMode: 'theme'
          },
          stage: {
            id: 'stage',
            enabled: true,
            displayId: 2,
            backgroundMode: 'black'
          },
          stream: {
            id: 'stream',
            enabled: true,
            displayId: 3,
            backgroundMode: 'black'
          }
        }
      })
    })

    renderHook(() => useDisplayHotplug({ isSettingsOpen: false, onScreens, toast }))
    await act(async () => {
      await Promise.resolve()
    })

    await act(async () => {
      displaysChanged?.([display(1, true, 'Built-in')])
      await Promise.resolve()
    })

    expect(closeRouteWindow).toHaveBeenCalledWith('route:primary')
    expect(closeStream).toHaveBeenCalled()
    expect(toast).toHaveBeenCalledWith(
      'Stage display disconnected — binding retained. Reassign in Settings when ready.',
      'warning'
    )
    expect(toast).toHaveBeenCalledWith(
      'External display disconnected — Audience is windowed on this screen. Reassign a display in Settings when ready.',
      'warning'
    )
    const patch = updateSettings.mock.calls[0]?.[0]
    expect(patch.stageRoutes.routes[0].bindingStatus).toBe('disconnected')
    expect(patch.stageRoutes.routes[0].enabled).toBe(true)
    expect(patch.outputs.stream.enabled).toBe(false)
    expect(openAudience).toHaveBeenCalledWith(undefined)
  })
})
