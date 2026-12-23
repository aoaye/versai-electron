import { useUIStore } from '../../../src/renderer/src/stores/uiStore'
import { act, renderHook } from '@testing-library/react'
import {
  resetDeferredEnabledOutputsForTests,
  useAppBoot
} from '../../../src/renderer/src/boot/useAppBoot'

const project = {
  metadata: { id: 'p1', name: 'Sunday', path: '/plans/sunday.json', lastModified: 0 },
  items: [],
  slidesData: {}
}

function bootOpts(
  overrides: Partial<Parameters<typeof useAppBoot>[0]> = {}
): Parameters<typeof useAppBoot>[0] {
  return {
    fetchInstalled: jest.fn(),
    activeProjectId: undefined as string | undefined,
    onProjectOpenSuccess: jest.fn(),
    setItems: jest.fn(),
    setHasUnsavedChanges: jest.fn(),
    setActiveProject: jest.fn(),
    setCrashRecoveryDialog: jest.fn(),
    setIsLaunchModalOpen: jest.fn(),
    setIsNewProjectModalOpen: jest.fn(),
    setIsOpeningProject: jest.fn(),
    toast: jest.fn(),
    ...overrides
  }
}

describe('useAppBoot', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    resetDeferredEnabledOutputsForTests()
    window.api = {
      settings: {
        get: jest.fn().mockResolvedValue({
          success: true,
          data: {
            theme: 'dark',
            language: 'en',
            autoUpdate: false,
            startupBehavior: 'dashboard'
          }
        }),
        update: jest.fn().mockResolvedValue({ success: true })
      },
      project: {
        probeAutosave: jest.fn().mockResolvedValue({
          success: true,
          data: { needsRecovery: false }
        }),
        discardAutosave: jest.fn().mockResolvedValue({ success: true }),
        open: jest.fn().mockResolvedValue({ success: true, data: project })
      },
      app: { signalReady: jest.fn() },
      diagnostics: { log: jest.fn() },
      audience: { openWindow: jest.fn() },
      stage: { openWindow: jest.fn() },
      stream: { openWindow: jest.fn() },
      display: { getScreens: jest.fn().mockResolvedValue({ success: true, data: [] }) },
      serviceEvents: {
        getOpenRun: jest.fn().mockResolvedValue({ success: true, data: null }),
        startRun: jest.fn(),
        endRun: jest.fn(),
        discardRun: jest.fn(),
        append: jest.fn(),
        appendBatch: jest.fn(),
        list: jest.fn()
      }
    } as unknown as typeof window.api
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('loads settings, probes autosave, opens the dashboard, and signals ready after 500ms', async () => {
    const opts = bootOpts()
    renderHook(() => useAppBoot(opts))

    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(window.api.settings.get).toHaveBeenCalled()
    expect(window.api.project.probeAutosave).toHaveBeenCalled()
    expect(useUIStore.getState().isReady).toBe(true)
    expect(opts.setItems).toHaveBeenCalledWith([], true)
    expect(opts.setIsLaunchModalOpen).toHaveBeenCalledWith(true)
    expect(opts.onProjectOpenSuccess).not.toHaveBeenCalled()

    await act(async () => {
      jest.advanceTimersByTime(500)
    })
    expect(opts.fetchInstalled).toHaveBeenCalled()
    expect(window.api.app.signalReady).toHaveBeenCalled()
  })

  it('keeps recovery paused and warns when the probe fails', async () => {
    ;(window.api.project.probeAutosave as jest.Mock).mockResolvedValueOnce({ success: false })
    const opts = bootOpts()
    renderHook(() => useAppBoot(opts))
    await act(async () => {
      await Promise.resolve()
    })
    expect(useUIStore.getState().isReady).toBe(false)
    expect(opts.toast).toHaveBeenCalledWith(expect.stringContaining('Recovery is paused'), 'danger')
    expect(window.api.project.discardAutosave).not.toHaveBeenCalled()
  })

  it.each([false, true])(
    'restores without opening last-project and warns for corrupt draft %s',
    async (corrupt) => {
      const snapshot = {
        version: 1,
        documentRecovery: corrupt
          ? {
              schemaVersion: 1,
              savedAt: 1,
              sessions: [
                {
                  sessionId: 'broken',
                  kind: 'song',
                  title: 'My hymn',
                  isDirty: true,
                  draft: { kind: 'song', title: 'My hymn', payload: '{' }
                }
              ]
            }
          : undefined,
        savedAt: 1,
        project: project.metadata,
        items: [],
        slidesByItemId: {},
        session: {
          activeId: '',
          liveId: '',
          activeSlideId: '',
          liveSlideId: ''
        }
      }
      ;(window.api.project.probeAutosave as jest.Mock).mockResolvedValue({
        success: true,
        data: {
          needsRecovery: true,
          snapshot,
          summary: { projectName: 'Sunday', savedAt: 1, itemCount: 0 }
        }
      })
      ;(window.api.settings.get as jest.Mock).mockResolvedValue({
        success: true,
        data: {
          theme: 'dark',
          language: 'en',
          autoUpdate: false,
          startupBehavior: 'last-project',
          recentProjects: [project.metadata]
        }
      })

      const opts = bootOpts()
      renderHook(() => useAppBoot(opts))

      await act(async () => {
        await Promise.resolve()
        await Promise.resolve()
      })

      expect(opts.setCrashRecoveryDialog).toHaveBeenCalled()
      expect(useUIStore.getState().isReady).toBe(false)
      const dialog = (opts.setCrashRecoveryDialog as jest.Mock).mock.calls[0][0]
      await act(async () => {
        dialog.onRestore()
        await Promise.resolve()
        await Promise.resolve()
      })

      expect(window.api.project.discardAutosave).not.toHaveBeenCalled()
      if (corrupt)
        expect(opts.toast).toHaveBeenCalledWith(
          expect.stringContaining('Could not open 1 draft (My hymn)'),
          'danger'
        )
      expect(window.api.project.open).not.toHaveBeenCalled()
      expect(opts.setIsLaunchModalOpen).not.toHaveBeenCalled()
    }
  )
})
