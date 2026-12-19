import {
  getAppSettings,
  getStoredWindowState,
  resetStore,
  restoreAppSettings,
  setStoredWindowState,
  updateAppSettings
} from '../../src/main/store'
import Store from 'electron-store'

jest.mock('electron-store')

describe('Store Logic', () => {
  const MockStore = Store as jest.MockedClass<typeof Store>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let mockStoreInstance: any // Still using any here because mocking is tricky with the complex Store type

  beforeEach(() => {
    resetStore()
    mockStoreInstance = {
      get: jest.fn(),
      set: jest.fn()
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    MockStore.mockImplementation(() => mockStoreInstance as any)
  })

  it('should get stored window state', () => {
    const mockState = { width: 800, height: 600 }
    mockStoreInstance.get.mockReturnValue(mockState)

    const state = getStoredWindowState()
    expect(state).toEqual(mockState)
    expect(mockStoreInstance.get).toHaveBeenCalledWith('windowState')
  })

  it('should set stored window state', () => {
    const newState = { width: 1200, height: 900, isMaximized: true }
    setStoredWindowState(newState)
    expect(mockStoreInstance.set).toHaveBeenCalledWith('windowState', newState)
  })

  it('should get default app settings', () => {
    const defaultSettings = {
      theme: 'system',
      language: 'en',
      autoUpdate: false
    }
    mockStoreInstance.get.mockReturnValueOnce(defaultSettings)

    const settings = getAppSettings()
    expect(settings).toEqual({
      ...defaultSettings,
      panelStates: {
        left: { collapsed: false, sizePct: 26 },
        right: { collapsed: false, sizePct: 24 },
        bottom: { collapsed: false, sizePct: 30 }
      }
    })
    expect(mockStoreInstance.get).toHaveBeenCalledWith('appSettings')
  })

  it('should update app settings', () => {
    const currentSettings = {
      theme: 'system',
      language: 'en',
      autoUpdate: false
    }
    mockStoreInstance.get.mockReturnValueOnce(currentSettings)

    updateAppSettings({ autoUpdate: true })

    expect(mockStoreInstance.set).toHaveBeenCalledWith('appSettings', {
      ...currentSettings,
      autoUpdate: true,
      panelStates: {
        left: { collapsed: false, sizePct: 26 },
        right: { collapsed: false, sizePct: 24 },
        bottom: { collapsed: false, sizePct: 30 }
      }
    })
  })

  it('should update app settings with shortcuts', () => {
    const currentSettings = {
      theme: 'system',
      language: 'en',
      autoUpdate: false,
      shortcuts: {
        nextSlide: 'ArrowRight',
        prevSlide: 'ArrowLeft',
        goLive: 'Space',
        blackout: 'Ctrl+B',
        logo: 'Ctrl+L',
        clear: 'Escape',
        save: 'Ctrl+S',
        search: 'Ctrl+F'
      }
    }
    mockStoreInstance.get.mockReturnValueOnce(currentSettings)

    const updatedShortcuts = {
      ...currentSettings.shortcuts,
      nextSlide: 'N'
    }

    updateAppSettings({ shortcuts: updatedShortcuts })

    expect(mockStoreInstance.set).toHaveBeenCalledWith('appSettings', {
      ...currentSettings,
      shortcuts: updatedShortcuts,
      panelStates: {
        left: { collapsed: false, sizePct: 26 },
        right: { collapsed: false, sizePct: 24 },
        bottom: { collapsed: false, sizePct: 30 }
      }
    })
  })

  it('merges nested panel size patches onto current panel state', () => {
    mockStoreInstance.get.mockReturnValueOnce({
      theme: 'system',
      language: 'en',
      autoUpdate: false,
      panelStates: {
        left: { collapsed: false, sizePct: 32 },
        right: { collapsed: true, sizePct: 20 },
        bottom: { collapsed: false, sizePct: 40 }
      }
    })

    updateAppSettings({
      panelStates: {
        left: { collapsed: true, sizePct: 32 },
        right: { collapsed: true, sizePct: 20 },
        bottom: { collapsed: false, sizePct: 40 }
      }
    })

    expect(mockStoreInstance.set).toHaveBeenCalledWith(
      'appSettings',
      expect.objectContaining({
        panelStates: {
          left: { collapsed: true, sizePct: 32 },
          right: { collapsed: true, sizePct: 20 },
          bottom: { collapsed: false, sizePct: 40 }
        }
      })
    )
  })

  it('normalizes legacy panelStates when restoring a backup', () => {
    restoreAppSettings({
      theme: 'dark',
      language: 'en',
      autoUpdate: false,
      panelStates: {
        leftCollapsed: true,
        topCenterCollapsed: false,
        bottomCollapsed: true
      } as never,
      selectedTab: 'library',
      recentProjects: [],
      startupBehavior: 'dashboard'
    })

    expect(mockStoreInstance.set).toHaveBeenCalledWith(
      'appSettings',
      expect.objectContaining({
        panelStates: {
          left: { collapsed: true, sizePct: 26 },
          right: { collapsed: false, sizePct: 24 },
          bottom: { collapsed: true, sizePct: 30 }
        }
      })
    )
  })

  it('migrates legacy panel layout into workspaceLayout on getAppSettings (VRS-193)', () => {
    mockStoreInstance.get.mockReturnValueOnce({
      theme: 'system',
      language: 'en',
      autoUpdate: false,
      panelStates: {
        left: { collapsed: true, sizePct: 20 },
        right: { collapsed: false, sizePct: 30 },
        bottom: { collapsed: false, sizePct: 25 }
      },
      leftPanelOrder: ['library-browser', 'service-flow', 'live-transcript']
    })

    const settings = getAppSettings()
    expect(settings.workspaceLayout?.schemaVersion).toBe(1)
    expect(settings.workspaceLayout?.presetOrigin).toBe('migrated-legacy')
    expect(settings.workspaceLayout?.dockview).toEqual(
      expect.objectContaining({
        __versaiLegacyMigration: 1,
        leftPanelOrder: ['library-browser', 'service-flow', 'live-transcript']
      })
    )
  })

  it('keeps a valid workspaceLayout and rejects corrupt writes (VRS-193)', () => {
    const valid = {
      schemaVersion: 1 as const,
      presetOrigin: 'custom' as const,
      updatedAt: 100,
      dockview: {
        panels: { 'editor-viewer': { id: 'editor-viewer' } },
        grid: {}
      }
    }
    mockStoreInstance.get.mockReturnValue({
      theme: 'system',
      language: 'en',
      autoUpdate: false,
      workspaceLayout: valid
    })

    expect(getAppSettings().workspaceLayout?.presetOrigin).toBe('custom')

    updateAppSettings({
      workspaceLayout: {
        schemaVersion: 99,
        presetOrigin: 'custom',
        updatedAt: 1,
        dockview: { panels: { 'editor-viewer': {} } }
      } as never
    })

    expect(mockStoreInstance.set).toHaveBeenCalledWith(
      'appSettings',
      expect.objectContaining({
        workspaceLayout: expect.objectContaining({
          schemaVersion: 1,
          presetOrigin: 'custom',
          updatedAt: 100
        })
      })
    )
  })

  it('rejects stale workspaceLayout writes with older updatedAt (VRS-193)', () => {
    const current = {
      schemaVersion: 1 as const,
      presetOrigin: 'default' as const,
      updatedAt: 200,
      dockview: {
        panels: { 'editor-viewer': { id: 'editor-viewer' } },
        grid: {}
      }
    }
    mockStoreInstance.get.mockReturnValue({
      theme: 'system',
      language: 'en',
      autoUpdate: false,
      workspaceLayout: current
    })

    updateAppSettings({
      workspaceLayout: {
        schemaVersion: 1,
        presetOrigin: 'custom',
        updatedAt: 50,
        dockview: {
          panels: { 'editor-viewer': { id: 'editor-viewer' } },
          grid: {}
        }
      }
    })

    expect(mockStoreInstance.set).toHaveBeenCalledWith(
      'appSettings',
      expect.objectContaining({
        workspaceLayout: expect.objectContaining({
          updatedAt: 200,
          presetOrigin: 'default'
        })
      })
    )
  })

  it('uses default layout when a present workspaceLayout is corrupt (VRS-193)', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    mockStoreInstance.get.mockReturnValueOnce({
      theme: 'system',
      language: 'en',
      autoUpdate: false,
      workspaceLayout: {
        schemaVersion: 99,
        presetOrigin: 'custom',
        updatedAt: 1,
        dockview: { panels: { 'editor-viewer': {} } }
      },
      panelStates: {
        left: { collapsed: true, sizePct: 20 },
        right: { collapsed: false, sizePct: 30 },
        bottom: { collapsed: false, sizePct: 25 }
      }
    })

    const settings = getAppSettings()
    expect(settings.workspaceLayout?.presetOrigin).toBe('default')
    expect(settings.workspaceLayout?.dockview).toEqual(
      expect.objectContaining({ __versaiPendingDefault: true })
    )
    expect(mockStoreInstance.set).toHaveBeenCalledWith(
      'appSettings',
      expect.objectContaining({
        workspaceLayout: expect.objectContaining({
          presetOrigin: 'default'
        })
      })
    )
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('round-trips a custom workspaceLayout through restoreAppSettings (VRS-193)', () => {
    const custom = {
      schemaVersion: 1 as const,
      presetOrigin: 'custom' as const,
      updatedAt: 77,
      dockview: {
        panels: { 'editor-viewer': { id: 'editor-viewer' } },
        grid: { width: 1200 }
      }
    }
    restoreAppSettings({
      theme: 'dark',
      language: 'en',
      autoUpdate: false,
      selectedTab: 'library',
      recentProjects: [],
      startupBehavior: 'dashboard',
      workspaceLayout: custom
    })
    expect(mockStoreInstance.set).toHaveBeenCalledWith(
      'appSettings',
      expect.objectContaining({
        workspaceLayout: expect.objectContaining({
          presetOrigin: 'custom',
          updatedAt: 77
        })
      })
    )
  })

  it('round-trips displayTemplates and displayTemplateAssignments through settings.get', () => {
    const { normaliseDisplayTemplates, defaultDisplayTemplateAssignments } =
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('../../src/shared/displayTemplates') as typeof import('../../src/shared/displayTemplates')
    const displayTemplates = normaliseDisplayTemplates(undefined)
    const displayTemplateAssignments = defaultDisplayTemplateAssignments()
    const currentSettings = {
      theme: 'system',
      language: 'en',
      autoUpdate: false,
      displayTemplates,
      displayTemplateAssignments
    }
    mockStoreInstance.get.mockReturnValue(currentSettings)

    const settings = getAppSettings()
    expect(settings.displayTemplates).toEqual(displayTemplates)
    expect(settings.displayTemplateAssignments).toEqual(displayTemplateAssignments)

    updateAppSettings({
      displayTemplates,
      displayTemplateAssignments
    })
    expect(mockStoreInstance.set).toHaveBeenCalledWith(
      'appSettings',
      expect.objectContaining({
        displayTemplates,
        displayTemplateAssignments
      })
    )
  })

  it('omits keys explicitly set to undefined when updating app settings', () => {
    mockStoreInstance.get.mockReturnValueOnce({
      theme: 'system',
      language: 'en',
      autoUpdate: false,
      scriptureLayout: 'lower-third',
      scriptureFont: 'serif',
      scriptureBackground: 'black',
      scriptureBackgroundCustomColor: '#111'
    })

    updateAppSettings({
      displayTemplates: [],
      scriptureLayout: undefined,
      scriptureFont: undefined,
      scriptureBackground: undefined,
      scriptureBackgroundCustomColor: undefined
    } as never)

    const written = mockStoreInstance.set.mock.calls[0][1] as Record<string, unknown>
    expect(written.scriptureLayout).toBeUndefined()
    expect(written.scriptureFont).toBeUndefined()
    expect(written.scriptureBackground).toBeUndefined()
    expect(written.scriptureBackgroundCustomColor).toBeUndefined()
    expect('scriptureLayout' in written).toBe(false)
    expect('scriptureFont' in written).toBe(false)
  })

  it('deletes clearKeys from the stored blob (IPC-safe clearance)', () => {
    mockStoreInstance.get.mockReturnValueOnce({
      theme: 'system',
      language: 'en',
      autoUpdate: false,
      scriptureLayout: 'lower-third',
      scriptureFont: 'serif',
      scriptureBackground: 'black',
      scriptureBackgroundCustomColor: '#111'
    })

    const rendererPatch = {
      displayTemplates: [] as unknown[],
      clearKeys: [
        'scriptureLayout',
        'scriptureFont',
        'scriptureBackground',
        'scriptureBackgroundCustomColor'
      ]
    }
    // Electron IPC drops undefined own props; clearKeys survives. Simulate that path.
    const afterIpc = JSON.parse(JSON.stringify(rendererPatch)) as typeof rendererPatch
    expect(afterIpc.clearKeys).toEqual(rendererPatch.clearKeys)
    expect('scriptureLayout' in JSON.parse(JSON.stringify({ scriptureLayout: undefined }))).toBe(
      false
    )

    updateAppSettings(afterIpc)

    const written = mockStoreInstance.set.mock.calls[0][1] as Record<string, unknown>
    expect('scriptureLayout' in written).toBe(false)
    expect('scriptureFont' in written).toBe(false)
    expect('scriptureBackground' in written).toBe(false)
    expect('scriptureBackgroundCustomColor' in written).toBe(false)
    expect('clearKeys' in written).toBe(false)
  })

  it('normalizes outputAspectRatio across get, update, and restore (UI-23)', () => {
    mockStoreInstance.get.mockReturnValueOnce({
      theme: 'dark',
      language: 'en',
      autoUpdate: false,
      outputAspectRatio: '999:1'
    })
    expect(getAppSettings().outputAspectRatio).toBe('16:9')

    mockStoreInstance.get.mockReturnValueOnce({
      theme: 'dark',
      language: 'en',
      autoUpdate: false
    })
    updateAppSettings({ outputAspectRatio: ' 32 : 9 ' })
    const written = mockStoreInstance.set.mock.calls[0][1] as { outputAspectRatio?: string }
    expect(written.outputAspectRatio).toBe('32:9')

    restoreAppSettings({
      theme: 'dark',
      language: 'en',
      autoUpdate: false,
      outputAspectRatio: '0:0'
    })
    const restored = mockStoreInstance.set.mock.calls[1][1] as { outputAspectRatio?: string }
    expect(restored.outputAspectRatio).toBe('16:9')
  })

  it('migrates legacy performanceMode and liveTranscriptionBackend in getAppSettings and restoreAppSettings', () => {
    mockStoreInstance.get.mockReturnValueOnce({
      theme: 'system',
      language: 'en',
      autoUpdate: false,
      performanceMode: 'balanced',
      liveTranscriptionBackend: 'parakeet-tdt-en'
    })
    const migrated = getAppSettings()
    expect(migrated.performanceMode).toBe('high')
    expect(migrated.transcriptDisplayPolish).toBe(true)
    expect(migrated.spokenLanguage).toEqual({ mode: 'fixed', language: 'en' })
    expect(migrated.asrTierMigrated).toBe(true)

    mockStoreInstance.set.mockClear()
    restoreAppSettings({
      theme: 'dark',
      language: 'en',
      autoUpdate: false,
      performanceMode: 'low-power' as never,
      liveTranscriptionBackend: 'nemotron-multi'
    })
    const restored = mockStoreInstance.set.mock.calls[0][1] as {
      performanceMode?: string
      spokenLanguage?: unknown
      asrTierMigrated?: boolean
    }
    expect(restored.performanceMode).toBe('standard')
    expect(restored.spokenLanguage).toEqual({ mode: 'auto' })
    expect(restored.asrTierMigrated).toBe(true)
  })
})
