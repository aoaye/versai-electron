import { BrowserWindow, screen, Display } from 'electron'
import { join } from 'path'
import { is } from '@electron-toolkit/utils'
import { getStoredWindowState, setStoredWindowState } from './store'
import {
  MAIN_WINDOW_MIN_HEIGHT,
  MAIN_WINDOW_MIN_WIDTH,
  clampWindowState
} from '@shared/windowBounds'
import icon from '../../resources/icon.png?asset'

let mainWindow: BrowserWindow | null = null
let splashWindow: BrowserWindow | null = null

const STREAM_CAPTURE_WIDTH = 1920
const STREAM_CAPTURE_HEIGHT = 1080

export function createSplashWindow(): BrowserWindow {
  splashWindow = new BrowserWindow({
    width: 500,
    height: 300,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    show: false,
    center: true,
    webPreferences: {
      sandbox: false
    }
  })

  splashWindow.webContents.on('console-message', (_event, _level, message, line, sourceId) => {
    console.log(`[SPLASH] ${message} (${sourceId}:${line})`)
  })

  // Load splash.html
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    splashWindow.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/splash.html`)
  } else {
    splashWindow.loadFile(join(__dirname, '../renderer/splash.html'))
  }

  splashWindow.on('ready-to-show', () => {
    splashWindow?.show()
  })

  return splashWindow
}

export function createMainWindow(): BrowserWindow {
  const windowState = clampWindowState(getStoredWindowState())

  mainWindow = new BrowserWindow({
    width: windowState.width,
    height: windowState.height,
    x: windowState.x,
    y: windowState.y,
    minWidth: MAIN_WINDOW_MIN_WIDTH,
    minHeight: MAIN_WINDOW_MIN_HEIGHT,
    show: false,
    frame: false,
    titleBarStyle: 'hidden',
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      webSecurity: false
    }
  })

  if (windowState.isMaximized) {
    mainWindow.maximize()
  }

  mainWindow.webContents.on('console-message', (_event, _level, message, line, sourceId) => {
    console.log(`[MAIN RENDERER] ${message} (${sourceId}:${line})`)
  })

  const saveState = (): void => {
    if (!mainWindow) return
    const bounds = mainWindow.getBounds()
    setStoredWindowState({
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      isMaximized: mainWindow.isMaximized()
    })
  }

  mainWindow.on('resize', saveState)
  mainWindow.on('move', saveState)
  mainWindow.on('close', saveState)
  mainWindow.on('maximize', () => mainWindow?.webContents.send('window-state-changed', true))
  mainWindow.on('unmaximize', () => mainWindow?.webContents.send('window-state-changed', false))
  // Use `closed` (not `close`) so a canceled beforeunload confirm leaves outputs open.
  mainWindow.on('closed', () => {
    mainWindow = null
    closeSecondaryWindows()
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return mainWindow
}

export function getMainWindow(): BrowserWindow | null {
  return mainWindow
}

export function getSplashWindow(): BrowserWindow | null {
  return splashWindow
}

function resolveDisplayBounds(
  displayId: number | undefined,
  options: { fullscreenWhenAssigned: boolean; fixedSize?: { width: number; height: number } }
): { bounds: { x: number; y: number; width: number; height: number }; isFullscreen: boolean } {
  const displays = screen.getAllDisplays()
  const primary = screen.getPrimaryDisplay()
  const target =
    displayId !== undefined ? displays.find((d: Display) => d.id === displayId) : undefined

  if (options.fixedSize) {
    const host = target || primary
    const { width, height } = options.fixedSize
    const x = host.bounds.x + Math.max(0, Math.floor((host.bounds.width - width) / 2))
    const y = host.bounds.y + Math.max(0, Math.floor((host.bounds.height - height) / 2))
    return {
      bounds: { x, y, width, height },
      isFullscreen: false
    }
  }

  if (target) {
    return {
      bounds: { ...target.bounds },
      isFullscreen: options.fullscreenWhenAssigned
    }
  }

  return {
    bounds: { x: 100, y: 100, width: 1280, height: 720 },
    isFullscreen: false
  }
}

function relocateWindow(
  win: BrowserWindow,
  displayId: number | undefined,
  options: { fullscreenWhenAssigned: boolean; fixedSize?: { width: number; height: number } }
): void {
  const { bounds, isFullscreen } = resolveDisplayBounds(displayId, options)
  if (win.isFullScreen()) {
    win.setFullScreen(false)
  }
  win.setBounds(bounds)
  win.setFullScreen(isFullscreen)
  if (!isFullscreen) {
    win.setMenuBarVisibility(false)
  }
}

let audienceWindow: BrowserWindow | null = null
let audienceDisplayId: number | undefined
let audienceFullscreen = false

export function getAudienceWindow(): BrowserWindow | null {
  return audienceWindow
}

export type AudienceWindowOptions = {
  /** Force fullscreen; default: true for non-primary displays, false for primary / unassigned */
  fullscreen?: boolean
}

export function createAudienceWindow(
  displayId?: number,
  options?: AudienceWindowOptions
): BrowserWindow {
  const primary = screen.getPrimaryDisplay()
  const isExternal = displayId !== undefined && displayId !== primary.id
  const wantFullscreen = options?.fullscreen ?? isExternal
  const hostDisplayId = displayId ?? primary.id

  const placeOptions = wantFullscreen
    ? { fullscreenWhenAssigned: true as const }
    : {
        fullscreenWhenAssigned: false as const,
        fixedSize: { width: 1280, height: 720 }
      }

  if (audienceWindow && !audienceWindow.isDestroyed()) {
    if (displayId !== audienceDisplayId || wantFullscreen !== audienceFullscreen) {
      relocateWindow(audienceWindow, hostDisplayId, placeOptions)
      audienceDisplayId = displayId
      audienceFullscreen = wantFullscreen
    }
    if (!audienceWindow.isVisible()) {
      audienceWindow.show()
    }
    return audienceWindow
  }

  const { bounds, isFullscreen } = resolveDisplayBounds(hostDisplayId, placeOptions)

  audienceWindow = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    fullscreen: isFullscreen,
    frame: !isFullscreen,
    autoHideMenuBar: true,
    title: 'VersAI Audience',
    backgroundColor: '#000000',
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      webSecurity: false
    }
  })

  audienceDisplayId = displayId
  audienceFullscreen = wantFullscreen

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    audienceWindow.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/audience.html`)
  } else {
    audienceWindow.loadFile(join(__dirname, '../renderer/audience.html'))
  }

  audienceWindow.on('closed', () => {
    audienceWindow = null
    audienceDisplayId = undefined
    audienceFullscreen = false
  })

  return audienceWindow
}

let stageWindow: BrowserWindow | null = null
let stageDisplayId: number | undefined

export function getStageWindow(): BrowserWindow | null {
  return stageWindow
}

export function createStageWindow(displayId?: number): BrowserWindow {
  if (stageWindow && !stageWindow.isDestroyed()) {
    if (displayId !== stageDisplayId) {
      relocateWindow(stageWindow, displayId, { fullscreenWhenAssigned: true })
      stageDisplayId = displayId
    }
    if (!stageWindow.isVisible()) {
      stageWindow.show()
    }
    return stageWindow
  }

  const { bounds, isFullscreen } = resolveDisplayBounds(displayId, {
    fullscreenWhenAssigned: true
  })

  stageWindow = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    fullscreen: isFullscreen,
    frame: !isFullscreen,
    autoHideMenuBar: true,
    backgroundColor: '#000000',
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      webSecurity: false
    }
  })

  stageDisplayId = displayId

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    stageWindow.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/stage.html`)
  } else {
    stageWindow.loadFile(join(__dirname, '../renderer/stage.html'))
  }

  stageWindow.on('closed', () => {
    stageWindow = null
    stageDisplayId = undefined
  })

  return stageWindow
}

let streamWindow: BrowserWindow | null = null
let streamDisplayId: number | undefined
let streamTransparent = true

export function getStreamWindow(): BrowserWindow | null {
  return streamWindow
}

export type StreamWindowOptions = {
  transparent?: boolean
}

export function createStreamWindow(
  displayId?: number,
  options?: StreamWindowOptions
): BrowserWindow {
  const wantTransparent = options?.transparent ?? true

  if (streamWindow && !streamWindow.isDestroyed()) {
    // Transparent flag requires recreate (Electron cannot toggle after create)
    if (wantTransparent !== streamTransparent) {
      const old = streamWindow
      streamWindow = null
      streamDisplayId = undefined
      old.removeAllListeners('closed')
      old.destroy()
    } else {
      if (displayId !== streamDisplayId) {
        relocateWindow(streamWindow, displayId, {
          fullscreenWhenAssigned: false,
          fixedSize: { width: STREAM_CAPTURE_WIDTH, height: STREAM_CAPTURE_HEIGHT }
        })
        streamDisplayId = displayId
      }
      if (!streamWindow.isVisible()) {
        streamWindow.show()
      }
      return streamWindow
    }
  }

  const { bounds, isFullscreen } = resolveDisplayBounds(displayId, {
    fullscreenWhenAssigned: false,
    fixedSize: { width: STREAM_CAPTURE_WIDTH, height: STREAM_CAPTURE_HEIGHT }
  })

  streamTransparent = wantTransparent
  streamDisplayId = displayId

  streamWindow = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    fullscreen: isFullscreen,
    frame: true,
    autoHideMenuBar: true,
    title: 'VersAI Stream Capture',
    backgroundColor: wantTransparent ? '#00000000' : '#000000',
    transparent: wantTransparent,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      webSecurity: false
    }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    streamWindow.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/stream.html`)
  } else {
    streamWindow.loadFile(join(__dirname, '../renderer/stream.html'))
  }

  streamWindow.on('closed', () => {
    streamWindow = null
    streamDisplayId = undefined
  })

  return streamWindow
}

/** Destroy every remaining window (stage / audience / stream / splash). Safe if already gone. */
export function closeSecondaryWindows(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.destroy()
    }
  }
}
