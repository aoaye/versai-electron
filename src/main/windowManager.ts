import { ProductionSessions } from './productionSessions'
import { inStandby } from './standby'
import { BrowserWindow, screen, Display } from 'electron'
import { join } from 'path'
import { is } from '@electron-toolkit/utils'
import { getStoredWindowState, setStoredWindowState } from './store'
import {
  MAIN_WINDOW_MIN_HEIGHT,
  MAIN_WINDOW_MIN_WIDTH,
  fitOperatorWindow
} from '@shared/windowBounds'
import icon from '../../resources/icon.png?asset'
import { getRendererIndexUrl } from './rendererOrigin'
import {
  closeAllWorkspacePopouts,
  installWorkspacePopoutWindowHandler,
  isWorkspacePopoutWindow
} from './workspacePopoutWindows'
import { setMainWindowRef } from './mainWindowRef'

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
      sandbox: true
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

// Renderer pages stay on their entry document. Navigation initiated by the
// main process (loadFile/loadURL) is separate from renderer navigation.
function protectWindow(win: BrowserWindow, operator = false): void {
  const contents = win.webContents
  contents.on('will-navigate', (event) => event.preventDefault())
  contents.on('will-redirect', (event) => event.preventDefault())
  if (!operator) contents.setWindowOpenHandler(() => ({ action: 'deny' }))
}

export function createMainWindow(): BrowserWindow {
  const saved = getStoredWindowState()
  const primary = screen.getPrimaryDisplay()
  const { x, y } = saved
  const display =
    typeof x === 'number' && typeof y === 'number'
      ? screen
          .getAllDisplays()
          .find(
            ({ bounds }) =>
              x >= bounds.x &&
              x < bounds.x + bounds.width &&
              y >= bounds.y &&
              y < bounds.y + bounds.height
          )
      : undefined
  const area = (display ?? primary).workArea
  const windowState = fitOperatorWindow(
    display ? saved : { ...saved, x: undefined, y: undefined },
    area
  )

  mainWindow = new BrowserWindow({
    width: windowState.width,
    height: windowState.height,
    x: windowState.x,
    y: windowState.y,
    minWidth: Math.min(MAIN_WINDOW_MIN_WIDTH, area.width),
    minHeight: Math.min(MAIN_WINDOW_MIN_HEIGHT, area.height),
    show: false,
    frame: false,
    titleBarStyle: 'hidden',
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true
    }
  })

  protectWindow(mainWindow, true)
  mainWindow.webContents.on('did-start-navigation', ({ isMainFrame, isSameDocument }) => {
    if (isMainFrame && !isSameDocument) productionSessions.stop()
  })
  mainWindow.webContents.on('render-process-gone', () => productionSessions.stop())
  mainWindow.webContents.on('destroyed', () => productionSessions.stop())
  setMainWindowRef(mainWindow)

  if (windowState.isMaximized) {
    mainWindow.maximize()
  }

  mainWindow.webContents.on('console-message', (_event, _level, message, line, sourceId) => {
    console.log(`[MAIN RENDERER] ${message} (${sourceId}:${line})`)
  })

  const saveState = (): void => {
    if (!mainWindow) return
    const bounds = mainWindow.getNormalBounds()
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
    setMainWindowRef(null)
    closeSecondaryWindows()
  })

  installWorkspacePopoutWindowHandler(mainWindow)

  // HMR for renderer base on electron-vite cli.
  // Packaged builds use the loopback renderer origin (VRS-195 pop-out same-origin contract).
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadURL(getRendererIndexUrl())
  }

  return mainWindow
}

export const productionSessions = new ProductionSessions(
  (target) => (target === 'Audience' ? getAudienceWindow() : getStreamWindow()),
  getMainWindow,
  inStandby
)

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

function notifyOutputWindowReady(role: 'audience' | 'stage' | 'stream', routeId?: string): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('outputs:window-ready', { role, routeId })
  }
  notifyOutputWindowsChanged()
}

export function getOpenOutputWindows(): { audience: boolean; stage: boolean; stream: boolean } {
  return {
    audience: Boolean(audienceWindow && !audienceWindow.isDestroyed()),
    stage: listOpenStageRouteIds().length > 0,
    stream: Boolean(streamWindow && !streamWindow.isDestroyed())
  }
}

function notifyOutputWindowsChanged(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('outputs:windows-changed', getOpenOutputWindows())
  }
}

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

  if (
    audienceWindow &&
    !audienceWindow.isDestroyed() &&
    (displayId !== audienceDisplayId || wantFullscreen !== audienceFullscreen) &&
    productionSessions.hasAuthorizedLayers(audienceWindow.webContents)
  ) {
    const old = audienceWindow
    audienceWindow = null
    old.destroy()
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
      additionalArguments: ['--versai-output=audience'],
      sandbox: true
    }
  })
  protectWindow(audienceWindow)
  productionSessions.watch(audienceWindow.webContents)

  audienceDisplayId = displayId
  audienceFullscreen = wantFullscreen

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    audienceWindow.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/audience.html`)
  } else {
    audienceWindow.loadFile(join(__dirname, '../renderer/audience.html'))
  }

  audienceWindow.webContents.on('did-finish-load', () => {
    notifyOutputWindowReady('audience')
  })

  const createdAudience = audienceWindow
  audienceWindow.on('closed', () => {
    if (audienceWindow !== createdAudience) return
    audienceWindow = null
    audienceDisplayId = undefined
    audienceFullscreen = false
    notifyOutputWindowsChanged()
  })

  return audienceWindow
}

const stageWindows = new Map<string, BrowserWindow>()
const stageRouteDisplays = new Map<string, number | undefined>()

export function getStageRouteWindow(routeId: string): BrowserWindow | null {
  const win = stageWindows.get(routeId)
  if (win && !win.isDestroyed()) return win
  return null
}

/** @deprecated Use getStageRouteWindow — primary route id `route:primary`. */
export function getStageWindow(): BrowserWindow | null {
  return getStageRouteWindow('route:primary')
}

function stageEntryUrl(routeId: string): string {
  const query = `routeId=${encodeURIComponent(routeId)}`
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    return `${process.env['ELECTRON_RENDERER_URL']}/stage.html?${query}`
  }
  return join(__dirname, '../renderer/stage.html')
}

export function createStageRouteWindow(routeId: string, displayId?: number): BrowserWindow {
  const existing = getStageRouteWindow(routeId)
  if (existing) {
    if (displayId !== stageRouteDisplays.get(routeId)) {
      relocateWindow(existing, displayId, { fullscreenWhenAssigned: true })
      stageRouteDisplays.set(routeId, displayId)
    }
    if (!existing.isVisible()) existing.show()
    return existing
  }

  const { bounds, isFullscreen } = resolveDisplayBounds(displayId, {
    fullscreenWhenAssigned: true
  })

  const stageWindow = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    fullscreen: isFullscreen,
    frame: !isFullscreen,
    autoHideMenuBar: true,
    title: 'VersAI Stage',
    backgroundColor: '#000000',
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      additionalArguments: ['--versai-output=stage'],
      sandbox: true
    }
  })
  protectWindow(stageWindow)

  stageRouteDisplays.set(routeId, displayId)
  stageWindows.set(routeId, stageWindow)

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    stageWindow.loadURL(stageEntryUrl(routeId))
  } else {
    stageWindow.loadFile(join(__dirname, '../renderer/stage.html'), {
      query: { routeId }
    })
  }

  stageWindow.webContents.on('did-finish-load', () => {
    notifyOutputWindowReady('stage', routeId)
  })

  stageWindow.on('closed', () => {
    stageWindows.delete(routeId)
    stageRouteDisplays.delete(routeId)
    notifyOutputWindowsChanged()
  })

  return stageWindow
}

export function closeStageRouteWindow(routeId: string): void {
  const win = getStageRouteWindow(routeId)
  if (win) win.close()
}

/** @deprecated Use createStageRouteWindow('route:primary', displayId). */
export function createStageWindow(displayId?: number): BrowserWindow {
  return createStageRouteWindow('route:primary', displayId)
}

export function syncStageRoutePayload(routeId: string, payload: unknown): void {
  const win = getStageRouteWindow(routeId)
  if (win && !win.isDestroyed()) {
    win.webContents.send('stage:sync-payload', payload)
  }
}

export function listOpenStageRouteIds(): string[] {
  return [...stageWindows.keys()].filter((id) => {
    const win = stageWindows.get(id)
    return win && !win.isDestroyed()
  })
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
    if (
      wantTransparent !== streamTransparent ||
      (displayId !== streamDisplayId &&
        productionSessions.hasAuthorizedLayers(streamWindow.webContents))
    ) {
      const old = streamWindow
      streamWindow = null
      streamDisplayId = undefined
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
      additionalArguments: ['--versai-output=stream'],
      sandbox: true
    }
  })
  protectWindow(streamWindow)
  productionSessions.watch(streamWindow.webContents)

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    streamWindow.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/stream.html`)
  } else {
    streamWindow.loadFile(join(__dirname, '../renderer/stream.html'))
  }

  streamWindow.webContents.on('did-finish-load', () => {
    notifyOutputWindowReady('stream')
  })

  const createdStream = streamWindow
  streamWindow.on('closed', () => {
    if (streamWindow !== createdStream) return
    streamWindow = null
    streamDisplayId = undefined
    notifyOutputWindowsChanged()
  })

  return streamWindow
}

/** Destroy dedicated output windows; workspace pop-outs redock first (VRS-195). */
export function closeSecondaryWindows(): void {
  closeAllWorkspacePopouts({ redock: true })
  for (const win of BrowserWindow.getAllWindows()) {
    if (win === mainWindow) continue
    if (isWorkspacePopoutWindow(win)) continue
    if (!win.isDestroyed()) {
      win.destroy()
    }
  }
}
