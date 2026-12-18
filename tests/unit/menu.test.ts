import { setMainWindowRef } from '../../src/main/mainWindowRef'
import { Menu, type BrowserWindow } from 'electron'
import { setupAppMenu } from '../../src/main/menu'

jest.mock('electron', () => ({
  app: {
    name: 'VersAI',
    isPackaged: false
  },
  Menu: {
    buildFromTemplate: jest.fn().mockImplementation((template) => template),
    setApplicationMenu: jest.fn()
  }
}))

describe('App Menu Configuration', () => {
  beforeEach(() => {
    jest.clearAllMocks()

    // Simulate mac/windows platform behavior
    Object.defineProperty(process, 'platform', {
      value: 'darwin'
    })
  })

  it('should build and set the application menu', () => {
    setupAppMenu()

    expect(Menu.buildFromTemplate).toHaveBeenCalled()
    expect(Menu.setApplicationMenu).toHaveBeenCalled()
  })

  it('should have custom File actions that send IPC messages', () => {
    setupAppMenu()

    const template = (Menu.buildFromTemplate as jest.Mock).mock.calls[0][0]

    // Find File menu (usually 2nd item on Mac due to appMenu)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const fileMenu = template.find((item: any) => item.label === 'File')
    expect(fileMenu).toBeDefined()

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const newProjectItem = fileMenu.submenu.find((item: any) => item.label === 'New Plan')
    expect(newProjectItem).toBeDefined()
    expect(newProjectItem.accelerator).toBe('CmdOrCtrl+N')

    // Test the click handler logic
    const mockWebContents = { send: jest.fn() }
    const mockWindow = {
      webContents: mockWebContents,
      focus: jest.fn(),
      isMinimized: () => false,
      isDestroyed: () => false
    }
    setMainWindowRef(mockWindow as unknown as BrowserWindow)

    // Trigger click
    newProjectItem.click({}, null)
    const help = template.find((item: { role: string }) => item.role === 'help')
    help.submenu.find((item: { label: string }) => item.label === 'VersAI Help').click()
    expect(mockWebContents.send).toHaveBeenCalledWith('menu-action', 'open-help')
    setMainWindowRef(null)

    expect(mockWebContents.send).toHaveBeenCalledWith('menu-action', 'new-project')
  })
})
