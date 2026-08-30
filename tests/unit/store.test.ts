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
})
