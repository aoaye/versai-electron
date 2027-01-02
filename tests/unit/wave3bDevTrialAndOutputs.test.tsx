import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { shouldUnlockPreCommercialCapabilities } from '../../src/main/entitlements/entitlementService'
import { getNdiAvailabilityGate } from '../../src/shared/ndi'
import { OutputConfigModal } from '../../src/renderer/src/components/workspace/OutputConfigModal'
import { OutputManager } from '../../src/renderer/src/components/workspace/OutputManager'
import {
  listEnabledStageRouteIds,
  openEnabledOutputWindows
} from '../../src/renderer/src/outputs/openEnabledOutputs'
import { OutputsSection } from '../../src/renderer/src/components/settings/sections/OutputsSection'
import { ToastProvider } from '../../src/renderer/src/components/ui/Toast'
import { useSettingsStore } from '../../src/renderer/src/stores/settingsStore'

describe('Wave 3B: Pre-commercial entitlements, NDI gating, voice nav default, and windowed outputs', () => {
  describe('Refinement 24 — pre-commercial local capability unlock', () => {
    it('unlocks capabilities in non-test environments unless VERSAI_ENFORCE_COMMERCIAL_GATES=1', () => {
      expect(shouldUnlockPreCommercialCapabilities({})).toBe(true)
      expect(shouldUnlockPreCommercialCapabilities({ NODE_ENV: 'production' })).toBe(true)
      expect(shouldUnlockPreCommercialCapabilities({ VERSAI_ENFORCE_COMMERCIAL_GATES: '1' })).toBe(
        false
      )
      expect(shouldUnlockPreCommercialCapabilities({ NODE_ENV: 'test' })).toBe(false)
      expect(shouldUnlockPreCommercialCapabilities({ JEST_WORKER_ID: '1' })).toBe(false)
    })
  })

  describe('Refinement 22 — honest NDI gate separation', () => {
    it('distinguishes platform_unsupported, runtime_missing, capability_denied, and ok', () => {
      expect(
        getNdiAvailabilityGate(true, { platformSupported: false, runtimePresent: false })
      ).toEqual(
        expect.objectContaining({
          allowed: false,
          reason: 'platform_unsupported'
        })
      )
      expect(
        getNdiAvailabilityGate(true, { platformSupported: true, runtimePresent: false })
      ).toEqual(
        expect.objectContaining({
          allowed: false,
          reason: 'runtime_missing'
        })
      )
      expect(
        getNdiAvailabilityGate(false, { platformSupported: true, runtimePresent: true })
      ).toEqual({
        allowed: false,
        reason: 'capability_denied',
        message: null
      })
      expect(
        getNdiAvailabilityGate(true, { platformSupported: true, runtimePresent: true })
      ).toEqual({
        allowed: true,
        reason: 'ok',
        message: null
      })
    })

    it('disables NDI toggle and explains platform limitation in OutputsSection when unsupported', async () => {
      ;(window as unknown as { api: unknown }).api = {
        ndi: {
          getStatus: jest.fn().mockResolvedValue({
            success: true,
            data: {
              phase: 'unavailable',
              detail: 'NDI is not enabled on this platform yet',
              diagnostics: {
                framesAccepted: 0,
                framesDropped: 0,
                audioChunksAccepted: 0,
                lastError: null,
                senderPid: null,
                platformSupported: false,
                runtimePresent: false
              }
            }
          }),
          onChanged: jest.fn(() => () => {})
        }
      }

      render(
        <ToastProvider>
          <OutputsSection matchingIds={null} screens={[]} />
        </ToastProvider>
      )

      await waitFor(() => {
        expect(screen.getByText(/supported on Linux x64 only/i)).toBeInTheDocument()
      })
      expect(screen.getByRole('switch', { name: 'Enable NDI network output' })).toBeDisabled()
    })
  })

  describe('Refinement 47 — voice navigation default', () => {
    const origApi = (window as unknown as { api?: unknown }).api

    afterEach(() => {
      ;(window as unknown as { api?: unknown }).api = origApi
      useSettingsStore.setState({ voiceNavigationCuesEnabled: false })
    })

    it('defaults to true for fresh and upgraded (missing key) profiles, preserves false opt-out, and fails closed on read error', async () => {
      const mockGet = jest.fn()
      ;(window as unknown as { api: unknown }).api = {
        settings: {
          get: mockGet,
          update: jest.fn().mockResolvedValue({ success: true })
        }
      }

      // Fresh profile: explicit true
      mockGet.mockResolvedValueOnce({ success: true, data: { voiceNavigationCuesEnabled: true } })
      await useSettingsStore.getState().loadSettings()
      expect(useSettingsStore.getState().voiceNavigationCuesEnabled).toBe(true)

      // Explicit saved opt-out: preserved as false
      mockGet.mockResolvedValueOnce({ success: true, data: { voiceNavigationCuesEnabled: false } })
      await useSettingsStore.getState().loadSettings()
      expect(useSettingsStore.getState().voiceNavigationCuesEnabled).toBe(false)

      // Upgraded profile with missing key: defaults to true
      mockGet.mockResolvedValueOnce({ success: true, data: {} })
      await useSettingsStore.getState().loadSettings()
      expect(useSettingsStore.getState().voiceNavigationCuesEnabled).toBe(true)

      // Failed read: fails closed to false
      mockGet.mockResolvedValueOnce({ success: false })
      await useSettingsStore.getState().loadSettings()
      expect(useSettingsStore.getState().voiceNavigationCuesEnabled).toBe(false)
    })
  })

  describe('Refinement 72 — independent windowed outputs on shared laptop display', () => {
    const origApi = (window as unknown as { api?: unknown }).api
    const origOutputs = useSettingsStore.getState().outputs
    const origStageRoutes = useSettingsStore.getState().stageRoutes

    afterEach(() => {
      ;(window as unknown as { api?: unknown }).api = origApi
      act(() => {
        useSettingsStore.setState({ outputs: origOutputs, stageRoutes: origStageRoutes })
      })
    })

    it('allows enabling Audience, Stage, and Stream simultaneously in windowed mode without displayId', async () => {
      const user = userEvent.setup()
      const origUpdateSettings = useSettingsStore.getState().updateSettings
      const updateSettings = jest.fn().mockResolvedValue(undefined)
      const openAudience = jest.fn().mockResolvedValue(undefined)
      const openStageRoute = jest
        .fn()
        .mockResolvedValue({ success: true, data: { routeId: 'route:primary' } })
      const openStream = jest.fn().mockResolvedValue(undefined)

      ;(window as unknown as { api: unknown }).api = {
        display: {
          getScreens: jest.fn().mockResolvedValue({
            success: true,
            data: [
              { id: 1, label: 'Laptop', bounds: { width: 1920, height: 1080 }, isPrimary: true }
            ]
          })
        },
        audience: { openWindow: openAudience, closeWindow: jest.fn(), sendSyncPayload: jest.fn() },
        stage: {
          openRouteWindow: openStageRoute,
          closeRouteWindow: jest.fn(),
          sendRouteSyncPayload: jest.fn()
        },
        stream: { openWindow: openStream, closeWindow: jest.fn(), sendSyncPayload: jest.fn() },
        ndi: {
          getStatus: jest.fn().mockResolvedValue({ success: false }),
          onChanged: jest.fn(() => () => {})
        }
      }

      useSettingsStore.setState({
        updateSettings,
        outputs: {
          audience: {
            id: 'audience',
            enabled: false,
            displayId: undefined,
            backgroundMode: 'black'
          },
          stage: { id: 'stage', enabled: false, displayId: undefined, backgroundMode: 'black' },
          stream: {
            id: 'stream',
            enabled: false,
            displayId: undefined,
            backgroundMode: 'transparent'
          }
        } as ReturnType<typeof useSettingsStore.getState>['outputs']
      })

      try {
        render(
          <ToastProvider>
            <OutputManager />
          </ToastProvider>
        )

        // Expand Outputs drawer
        await user.click(screen.getByRole('button', { name: /outputs/i }))

        // Toggle Audience, Stage, and Stream ON while all three are unassigned (windowed)
        await user.click(screen.getByRole('switch', { name: /turn on audience display/i }))
        await user.click(screen.getByRole('switch', { name: /turn on stage confidence/i }))
        await user.click(screen.getByRole('switch', { name: /turn on stream capture/i }))

        expect(openAudience).toHaveBeenCalledWith(undefined)
        expect(openStageRoute).toHaveBeenCalledWith('route:primary', undefined)
        expect(openStream).toHaveBeenCalledWith(undefined, { transparent: true })
      } finally {
        act(() => {
          useSettingsStore.setState({ updateSettings: origUpdateSettings })
        })
      }
    })

    it('keeps enabled windowed Stage active, syncs stageRoutes, and relocates windowed on Save in OutputConfigModal', async () => {
      const user = userEvent.setup()
      const origUpdateSettings = useSettingsStore.getState().updateSettings
      const updateSettings = jest.fn().mockResolvedValue(undefined)
      const openRouteWindow = jest
        .fn()
        .mockResolvedValue({ success: true, data: { routeId: 'route:primary' } })
      const closeRouteWindow = jest.fn().mockResolvedValue(undefined)
      const onClose = jest.fn()

      ;(window as unknown as { api: unknown }).api = {
        display: {
          getScreens: jest.fn().mockResolvedValue({ success: true, data: [] })
        },
        audience: {
          sendSyncPayload: jest.fn()
        },
        stage: {
          openRouteWindow,
          closeRouteWindow,
          sendRouteSyncPayload: jest.fn()
        }
      }

      useSettingsStore.setState({
        updateSettings,
        outputs: {
          audience: {
            id: 'audience',
            enabled: false,
            displayId: undefined,
            backgroundMode: 'black'
          },
          stage: {
            id: 'stage',
            enabled: true,
            displayId: undefined,
            backgroundMode: 'black'
          },
          stream: {
            id: 'stream',
            enabled: false,
            displayId: undefined,
            backgroundMode: 'transparent'
          }
        } as ReturnType<typeof useSettingsStore.getState>['outputs']
      })

      try {
        render(
          <ToastProvider>
            <OutputConfigModal profileId="stage" onClose={onClose} />
          </ToastProvider>
        )
        expect(screen.getByText('This screen (windowed)')).toBeInTheDocument()
        expect(screen.queryByText('Not Assigned')).toBeNull()

        await user.click(screen.getByRole('button', { name: /save settings/i }))

        expect(closeRouteWindow).not.toHaveBeenCalled()
        expect(updateSettings).toHaveBeenCalledWith(
          expect.objectContaining({
            outputs: expect.objectContaining({
              stage: expect.objectContaining({ enabled: true, displayId: undefined })
            }),
            stageRoutes: expect.objectContaining({
              routes: expect.arrayContaining([
                expect.objectContaining({
                  id: 'route:primary',
                  enabled: true,
                  displayId: undefined
                })
              ])
            })
          })
        )
        expect(openRouteWindow).toHaveBeenCalledWith('route:primary', undefined)
        expect(onClose).toHaveBeenCalled()
      } finally {
        act(() => {
          useSettingsStore.setState({ updateSettings: origUpdateSettings })
        })
      }
    })

    it('reopens windowed Audience, Stage, and Stream together via openEnabledOutputWindows', async () => {
      const openAudience = jest.fn().mockResolvedValue(undefined)
      const openStageRoute = jest
        .fn()
        .mockResolvedValue({ success: true, data: { routeId: 'route:primary' } })
      const openStream = jest.fn().mockResolvedValue(undefined)

      ;(window as unknown as { api: unknown }).api = {
        audience: { openWindow: openAudience, sendSyncPayload: jest.fn() },
        stage: { openRouteWindow: openStageRoute, sendRouteSyncPayload: jest.fn() },
        stream: { openWindow: openStream, sendSyncPayload: jest.fn() }
      }

      await openEnabledOutputWindows({
        audience: {
          id: 'audience',
          enabled: true,
          displayId: undefined,
          backgroundMode: 'black'
        },
        stage: {
          id: 'stage',
          enabled: true,
          displayId: undefined,
          backgroundMode: 'black'
        },
        stream: {
          id: 'stream',
          enabled: true,
          displayId: undefined,
          backgroundMode: 'transparent'
        }
      })

      expect(openAudience).toHaveBeenCalledWith(undefined)
      expect(openStageRoute).toHaveBeenCalledWith('route:primary', undefined)
      expect(openStream).toHaveBeenCalledWith(undefined, { transparent: true })
    })

    it('resets stale disconnected bindingStatus to available when reassigning Stage to windowed mode', async () => {
      const user = userEvent.setup()
      const origUpdateSettings = useSettingsStore.getState().updateSettings
      const updateSettings = jest.fn().mockResolvedValue(undefined)
      const openRouteWindow = jest
        .fn()
        .mockResolvedValue({ success: true, data: { routeId: 'route:primary' } })

      ;(window as unknown as { api: unknown }).api = {
        display: {
          getScreens: jest.fn().mockResolvedValue({ success: true, data: [] })
        },
        audience: { sendSyncPayload: jest.fn() },
        stage: {
          openRouteWindow,
          closeRouteWindow: jest.fn(),
          sendRouteSyncPayload: jest.fn()
        }
      }

      useSettingsStore.setState({
        updateSettings,
        outputs: {
          audience: {
            id: 'audience',
            enabled: false,
            displayId: undefined,
            backgroundMode: 'black'
          },
          stage: {
            id: 'stage',
            enabled: true,
            displayId: 99,
            backgroundMode: 'black'
          },
          stream: {
            id: 'stream',
            enabled: false,
            displayId: undefined,
            backgroundMode: 'transparent'
          }
        } as ReturnType<typeof useSettingsStore.getState>['outputs'],
        stageRoutes: {
          formatVersion: 1,
          routes: [
            {
              id: 'route:primary',
              name: 'Stage',
              profileId: 'builtin:stage-confidence',
              displayId: 99,
              enabled: true,
              bindingStatus: 'disconnected'
            }
          ]
        }
      })

      try {
        render(
          <ToastProvider>
            <OutputConfigModal profileId="stage" onClose={() => {}} />
          </ToastProvider>
        )

        await user.click(screen.getByRole('button', { name: /this screen \(windowed\)/i }))
        await user.click(screen.getByRole('button', { name: /save settings/i }))

        const savedArg = updateSettings.mock.calls[0]?.[0] as {
          stageRoutes?: ReturnType<typeof useSettingsStore.getState>['stageRoutes']
        }
        expect(savedArg?.stageRoutes?.routes[0]).toEqual(
          expect.objectContaining({
            id: 'route:primary',
            displayId: undefined,
            enabled: true,
            bindingStatus: 'available'
          })
        )
        expect(listEnabledStageRouteIds(savedArg?.stageRoutes, 'builtin:stage-confidence')).toEqual(
          ['route:primary']
        )
      } finally {
        act(() => {
          useSettingsStore.setState({ updateSettings: origUpdateSettings })
        })
      }
    })
  })
})
