import {
  getAppSettings,
  getStoredWindowState,
  resetStore,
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
    expect(settings).toEqual(defaultSettings)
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
      autoUpdate: true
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
      shortcuts: updatedShortcuts
    })
  })
})
