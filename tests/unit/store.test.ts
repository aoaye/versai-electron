/* eslint-disable @typescript-eslint/no-require-imports */
import { getStoredWindowState, setStoredWindowState, resetStore } from '../../src/main/store'
import Store = require('electron-store')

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
})
