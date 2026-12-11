import { directRecordingUrl } from '../../../media/linkedRecording'
import { BrowserWindow, ipcMain, Menu, session, shell } from 'electron'
import { randomUUID } from 'node:crypto'
import { getMainWindow } from '../../windowManager'

export interface WebLyricSelection {
  text: string
  page: string
  title: string
}
export function songSearchUrl(title: string, artist: string): string {
  if (
    typeof title !== 'string' ||
    typeof artist !== 'string' ||
    !title.trim() ||
    title.length > 250 ||
    artist.length > 250
  )
    throw new Error('Enter a song title and optional artist.')
  const query = [title.trim(), artist.trim(), 'lyrics'].filter(Boolean).join(' ')
  return 'https://www.google.com/search?q=' + encodeURIComponent(query)
}
/** The operator selects the source page and the passage to import. */
export function registerLyricWebSearch(): void {
  ipcMain.handle('songs:openLyricVideo', async (event, id, seconds) => {
    const main = getMainWindow()?.webContents
    if (
      !main ||
      event.sender !== main ||
      event.senderFrame !== main.mainFrame ||
      typeof id !== 'string' ||
      id.length > 8192 ||
      !Number.isSafeInteger(seconds) ||
      seconds < 0
    )
      throw new Error('Invalid video cue.')
    if (/^[-_a-zA-Z0-9]{11}$/.test(id)) {
      await shell.openExternal('https://www.youtube.com/watch?v=' + id + '&t=' + seconds + 's')
    } else {
      const url = directRecordingUrl(id)
      url.hash = 't=' + seconds
      await shell.openExternal(url.href)
    }
  })
  ipcMain.handle(
    'songs:searchLyricWeb',
    async (event, title, artist): Promise<WebLyricSelection | null> => {
      const parent = getMainWindow()
      if (
        !parent ||
        event.sender !== parent.webContents ||
        event.senderFrame !== parent.webContents.mainFrame
      )
        throw new Error('Open the song editor in the main window.')
      const url = songSearchUrl(title, artist)
      const isolated = session.fromPartition('lyric-search-' + randomUUID())
      isolated.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
      isolated.setPermissionCheckHandler(() => false)
      isolated.on('will-download', (event) => event.preventDefault())
      const win = new BrowserWindow({
        parent,
        modal: true,
        width: 940,
        height: 740,
        title: 'Find lyrics · Select the words, then right-click to use them',
        webPreferences: {
          session: isolated,
          sandbox: true,
          nodeIntegration: false,
          contextIsolation: true,
          webviewTag: false
        }
      })
      win.removeMenu()
      const contents = win.webContents
      contents.on('page-title-updated', (e) => e.preventDefault())
      const https = (address: string): boolean => {
        try {
          return new URL(address).protocol === 'https:'
        } catch {
          return false
        }
      }
      contents.on('will-navigate', (e, target) => {
        if (!https(target)) e.preventDefault()
      })
      contents.on('will-redirect', (e, target) => {
        if (!https(target)) e.preventDefault()
      })
      contents.setWindowOpenHandler(({ url: target }) => {
        if (https(target)) void contents.loadURL(target).catch(() => {})
        return { action: 'deny' }
      })
      return new Promise((resolve, reject) => {
        let selected: WebLyricSelection | null = null
        contents.on('context-menu', (_event, params) => {
          const text = params.selectionText.trim()
          Menu.buildFromTemplate([
            {
              label: 'Use selected lyrics in song editor',
              enabled: Boolean(text) && text.length <= 50000 && https(params.pageURL),
              click: () => {
                selected = { text, page: params.pageURL, title: contents.getTitle() }
                win.close()
              }
            },
            {
              label: 'Back',
              enabled: contents.navigationHistory.canGoBack(),
              click: () => contents.navigationHistory.goBack()
            },
            { role: 'copy' }
          ]).popup({ window: win })
        })
        win.once('closed', () => {
          resolve(selected)
          void isolated.clearStorageData().catch(() => {})
        })
        void win.loadURL(url).catch((error: Error) => {
          // Client-side redirects can supersede the initial navigation.
          if (!win.isDestroyed() && (error as NodeJS.ErrnoException).code !== 'ERR_ABORTED') {
            reject(error)
            win.close()
          }
        })
      })
    }
  )
}
