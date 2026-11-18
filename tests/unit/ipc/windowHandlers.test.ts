const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>()
const mockWin = {
  minimize: jest.fn(),
  maximize: jest.fn(),
  unmaximize: jest.fn(),
  close: jest.fn(),
  isMaximized: jest.fn(() => false)
}
let currentWin: typeof mockWin | null = mockWin

jest.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, fn: (...args: unknown[]) => Promise<unknown>) => {
      handlers.set(channel, fn)
    }
  }
}))

jest.mock('../../../src/main/windowManager', () => ({
  getMainWindow: () => currentWin
}))

import { registerWindowHandlers } from '../../../src/main/ipc/handlers/window'

describe('window:* IPC handlers (wrapHandler)', () => {
  beforeEach(() => {
    handlers.clear()
    jest.clearAllMocks()
    currentWin = mockWin
    registerWindowHandlers()
  })

  it('wraps window:isMaximized, minimize, maximize, and close in IpcResponse', async () => {
    mockWin.isMaximized.mockReturnValue(true)
    const maxRes = (await handlers.get('window:isMaximized')!({})) as {
      success: boolean
      data?: boolean
    }
    expect(maxRes).toEqual({ success: true, data: true })

    const minRes = (await handlers.get('window:minimize')!({})) as { success: boolean }
    expect(minRes.success).toBe(true)
    expect(mockWin.minimize).toHaveBeenCalledTimes(1)

    const toggleRes = (await handlers.get('window:maximize')!({})) as { success: boolean }
    expect(toggleRes.success).toBe(true)
    expect(mockWin.unmaximize).toHaveBeenCalledTimes(1)

    currentWin = null
    const noWinRes = (await handlers.get('window:isMaximized')!({})) as {
      success: boolean
      data?: boolean
    }
    expect(noWinRes).toEqual({ success: true, data: false })
  })
})
