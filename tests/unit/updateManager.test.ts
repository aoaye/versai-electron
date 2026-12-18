import { existsSync } from 'node:fs'
import { app } from 'electron'
import { autoUpdater } from 'electron-updater'
import {
  initAutoUpdater,
  checkForUpdates,
  downloadUpdate,
  installUpdate
} from '../../src/main/updateManager'

jest.mock('node:fs', () => ({ ...jest.requireActual('node:fs'), existsSync: jest.fn() }))

jest.mock('electron', () => ({
  app: {
    isPackaged: false,
    getVersion: jest.fn().mockReturnValue('1.0.0')
  }
}))

jest.mock('electron-updater', () => ({
  autoUpdater: {
    autoDownload: true,
    allowPrerelease: true,
    logger: {},
    checkForUpdates: jest.fn(),
    downloadUpdate: jest.fn(),
    quitAndInstall: jest.fn()
  }
}))

describe('updateManager', () => {
  const resources = process.resourcesPath
  afterAll(() => {
    process.resourcesPath = resources
  })
  beforeEach(() => {
    process.resourcesPath = '/app/resources'
    jest.mocked(existsSync).mockReturnValue(true)
    jest.clearAllMocks()
    // reset default state
    ;(app as { isPackaged: boolean }).isPackaged = false
  })

  describe('initAutoUpdater', () => {
    it('should configure autoUpdater but return early in development', () => {
      initAutoUpdater()
      expect(autoUpdater.autoDownload).toBe(false)
      expect(autoUpdater.allowPrerelease).toBe(false)
      expect(autoUpdater.logger).not.toBeNull()
    })

    it('should set logger to null in packaged build', () => {
      ;(app as { isPackaged: boolean }).isPackaged = true
      initAutoUpdater()
      expect(autoUpdater.autoDownload).toBe(false)
      expect(autoUpdater.allowPrerelease).toBe(false)
      expect(autoUpdater.logger).toBeNull()
    })
  })

  it('blocks checks, downloads and installs in a packaged build without a feed', async () => {
    ;(app as { isPackaged: boolean }).isPackaged = true
    jest.mocked(existsSync).mockReturnValue(false)
    expect((await checkForUpdates()).releaseNotes).toMatch(/no update feed/)
    await expect(downloadUpdate()).rejects.toThrow(/no update feed/)
    await expect(installUpdate()).rejects.toThrow(/no update feed/)
    expect(autoUpdater.checkForUpdates).not.toHaveBeenCalled()
    expect(autoUpdater.downloadUpdate).not.toHaveBeenCalled()
    expect(autoUpdater.quitAndInstall).not.toHaveBeenCalled()
  })

  describe('checkForUpdates', () => {
    it('should return not-available in development', async () => {
      const result = await checkForUpdates()
      expect(result).toEqual({
        status: 'not-available',
        releaseNotes: 'Auto updates are available only in packaged builds.'
      })
      expect(autoUpdater.checkForUpdates).not.toHaveBeenCalled()
    })

    it('should check for updates and return available when a new version exists', async () => {
      ;(app as { isPackaged: boolean }).isPackaged = true
      ;(autoUpdater.checkForUpdates as jest.Mock).mockResolvedValue({
        isUpdateAvailable: true,
        updateInfo: {
          version: '1.1.0',
          releaseNotes: 'New feature support'
        }
      })

      const result = await checkForUpdates()
      expect(result).toEqual({
        status: 'available',
        version: '1.1.0',
        releaseNotes: 'New feature support'
      })
      expect(autoUpdater.checkForUpdates).toHaveBeenCalled()
    })

    it('respects the updater decision when a different release is ineligible', async () => {
      ;(app as { isPackaged: boolean }).isPackaged = true
      ;(autoUpdater.checkForUpdates as jest.Mock).mockResolvedValue({
        isUpdateAvailable: false,
        updateInfo: { version: '0.9.0' }
      })
      expect(await checkForUpdates()).toEqual({ status: 'not-available' })
    })

    it('should return not-available when version matches', async () => {
      ;(app as { isPackaged: boolean }).isPackaged = true
      ;(autoUpdater.checkForUpdates as jest.Mock).mockResolvedValue({
        isUpdateAvailable: true,
        updateInfo: {
          version: '1.0.0',
          releaseNotes: 'Some notes'
        }
      })

      const result = await checkForUpdates()
      expect(result).toEqual({
        status: 'not-available'
      })
    })

    it('should handle formatReleaseNotes with string array and null', async () => {
      ;(app as { isPackaged: boolean }).isPackaged = true
      ;(autoUpdater.checkForUpdates as jest.Mock).mockResolvedValue({
        isUpdateAvailable: true,
        updateInfo: {
          version: '1.1.0',
          releaseNotes: ['Note 1', 'Note 2', { note: 'Note 3' }, null] as unknown as string[]
        }
      })

      const result = await checkForUpdates()
      expect(result).toEqual({
        status: 'available',
        version: '1.1.0',
        releaseNotes: 'Note 1\n\nNote 2\n\nNote 3'
      })
    })
  })

  describe('downloadUpdate', () => {
    it('should throw error in development', async () => {
      await expect(downloadUpdate()).rejects.toThrow(
        'Auto updates are available only in packaged builds.'
      )
    })

    it('should call autoUpdater.downloadUpdate in packaged build', async () => {
      ;(app as { isPackaged: boolean }).isPackaged = true
      await downloadUpdate()
      expect(autoUpdater.downloadUpdate).toHaveBeenCalled()
    })
  })

  describe('installUpdate', () => {
    it('should throw error in development', async () => {
      await expect(installUpdate()).rejects.toThrow(
        'Auto updates are available only in packaged builds.'
      )
    })

    it('should call autoUpdater.quitAndInstall in packaged build', async () => {
      ;(app as { isPackaged: boolean }).isPackaged = true
      await installUpdate()
      expect(autoUpdater.quitAndInstall).toHaveBeenCalled()
    })
  })
})
