/**
 * Managed workspace pop-out BrowserWindows (VRS-195).
 * Separate from Audience / Stage / Stream output windows.
 */

import { BrowserWindow, screen, type HandlerDetails } from 'electron'
import { join } from 'path'
import icon from '../../resources/icon.png?asset'
import {
  recoverWorkspacePopoutBounds,
  toRelativeBounds,
  type WorkspacePopoutBounds,
  type WorkspacePopoutPersistedMeta
} from '@shared/workspacePopoutBounds'
import {
  buildWorkspacePopoutUrl,
  isAllowlistedWorkspacePopoutUrl,
  parseWorkspacePopoutFrameName
} from '@shared/workspacePopoutUrl'
import { getRendererOriginSync, getWorkspacePopoutUrl } from './rendererOrigin'
import { getMainWindowRef } from './mainWindowRef'

const WORKSPACE_POPOUT_SYMBOL = Symbol('versai-workspace-popout')

export type WorkspacePopoutRecord = {
  groupId: string
  dockviewId: string
  window: BrowserWindow
  displayId: number
  bounds: WorkspacePopoutBounds
}

const registry = new Map<string, WorkspacePopoutRecord>()
const pendingBounds = new Map<string, WorkspacePopoutPersistedMeta>()
export function isWorkspacePopoutWindow(win: BrowserWindow): boolean {
  return Boolean(
    (win as BrowserWindow & { [WORKSPACE_POPOUT_SYMBOL]?: boolean })[WORKSPACE_POPOUT_SYMBOL]
  )
}

function markWorkspacePopoutWindow(win: BrowserWindow): void {
  ;(win as BrowserWindow & { [WORKSPACE_POPOUT_SYMBOL]?: boolean })[WORKSPACE_POPOUT_SYMBOL] = true
}

function listDisplayBounds(): Array<{
  id: number
  bounds: { x: number; y: number; width: number; height: number }
  isPrimary: boolean
}> {
  return screen.getAllDisplays().map((d) => ({
    id: d.id,
    bounds: d.workArea,
    isPrimary: d.id === screen.getPrimaryDisplay().id
  }))
}

export function setPendingWorkspacePopoutBounds(entries: WorkspacePopoutPersistedMeta[]): void {
  pendingBounds.clear()
  for (const entry of entries) {
    pendingBounds.set(entry.groupId, entry)
  }
}

export function listWorkspacePopoutRecords(): WorkspacePopoutRecord[] {
  return [...registry.values()].filter((r) => !r.window.isDestroyed())
}

export function getWorkspacePopoutRecord(groupId: string): WorkspacePopoutRecord | null {
  const rec = registry.get(groupId)
  if (!rec || rec.window.isDestroyed()) return null
  return rec
}

function persistBoundsFromWindow(rec: WorkspacePopoutRecord): void {
  const bounds = rec.window.getBounds()
  rec.bounds = { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height }
  rec.displayId = screen.getDisplayMatching(bounds).id
}

function emitBoundsChanged(): void {
  const main = getMainWindowRef()
  if (!main || main.isDestroyed()) return
  const payload = listWorkspacePopoutRecords().map((r) => ({
    groupId: r.groupId,
    displayId: r.displayId,
    bounds: r.bounds,
    relativeBounds: toRelativeBounds(r.bounds, screen.getDisplayMatching(r.bounds).workArea)
  }))
  main.webContents.send('workspacePopout:bounds-changed', payload)
}

function attachBoundsListeners(rec: WorkspacePopoutRecord): void {
  const save = (): void => {
    if (rec.window.isDestroyed()) return
    persistBoundsFromWindow(rec)
    emitBoundsChanged()
  }
  rec.window.on('move', save)
  rec.window.on('resize', save)
  rec.window.on('closed', () => {
    registry.delete(rec.groupId)
    emitBoundsChanged()
  })
}

function parseOpenFeatures(features: string): Partial<WorkspacePopoutBounds> {
  const out: Partial<WorkspacePopoutBounds> = {}
  for (const part of features.split(',')) {
    const [k, v] = part.split('=')
    if (!k || v === undefined) continue
    const n = Number(v)
    if (!Number.isFinite(n)) continue
    if (k === 'left') out.x = n
    if (k === 'top') out.y = n
    if (k === 'width') out.width = n
    if (k === 'height') out.height = n
  }
  return out
}

function resolveOpenBounds(
  groupId: string,
  features: string
): {
  bounds: WorkspacePopoutBounds
  displayId: number
} {
  const pending = pendingBounds.get(groupId)
  const displays = listDisplayBounds()
  const recovered = recoverWorkspacePopoutBounds({
    displays,
    displayId: pending?.displayId,
    relativeBounds: pending?.relativeBounds,
    position: pending?.position ?? parseOpenFeatures(features)
  })
  return { bounds: recovered.bounds, displayId: recovered.displayId }
}

export function handleWorkspacePopoutWindowOpen(details: HandlerDetails): {
  action: 'allow' | 'deny'
  overrideBrowserWindowOptions?: Electron.BrowserWindowConstructorOptions
} {
  const origin = getRendererOriginSync()
  if (!origin) {
    console.warn('[workspace-popout] denied: renderer origin not ready')
    return { action: 'deny' }
  }

  const parsed = parseWorkspacePopoutFrameName(details.frameName)
  if (!parsed) {
    console.warn('[workspace-popout] denied unknown frame:', details.frameName)
    return { action: 'deny' }
  }

  // Electron may open about:blank first, then navigate to popout.html. Deny only
  // when the URL is neither blank nor an allowlisted pop-out document.
  const isBlank = details.url === 'about:blank' || details.url === ''
  if (!isBlank && !isAllowlistedWorkspacePopoutUrl(details.url, origin)) {
    console.warn('[workspace-popout] denied non-allowlisted URL:', details.url, 'origin:', origin)
    return { action: 'deny' }
  }

  const { bounds } = resolveOpenBounds(parsed.groupId, details.features)

  return {
    action: 'allow',
    overrideBrowserWindowOptions: {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      minWidth: 320,
      minHeight: 240,
      autoHideMenuBar: true,
      title: 'VersAI Workspace',
      backgroundColor: '#1a1a1a',
      show: false,
      ...(process.platform === 'linux' ? { icon } : {}),
      webPreferences: {
        // Electron 39+: child windows default to sandboxed. A sandbox mismatch
        // with the unsandboxed opener creates an isolated process and
        // window.open() returns null (Dockview reports a blocked pop-up).
        preload: join(__dirname, '../preload/index.js'),
        sandbox: false,
        webSecurity: false
      }
    }
  }
}

function registerCreatedPopoutWindow(child: BrowserWindow, frameName?: string): void {
  markWorkspacePopoutWindow(child)
  const parsed = frameName ? parseWorkspacePopoutFrameName(frameName) : null
  if (!parsed) {
    console.warn('[workspace-popout] created window without parseable frame name')
    return
  }

  const bounds = child.getBounds()
  const rec: WorkspacePopoutRecord = {
    groupId: parsed.groupId,
    dockviewId: parsed.dockviewId,
    window: child,
    displayId: screen.getDisplayMatching(bounds).id,
    bounds: {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height
    }
  }
  registry.set(parsed.groupId, rec)
  attachBoundsListeners(rec)

  child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  child.webContents.on('will-navigate', (event, url) => {
    const origin = getRendererOriginSync()
    if (!origin || !isAllowlistedWorkspacePopoutUrl(url, origin)) {
      event.preventDefault()
    }
  })

  child.once('ready-to-show', () => {
    if (!child.isDestroyed()) child.show()
  })

  emitBoundsChanged()
}

export function relocateWorkspacePopoutsForDisplayChange(): void {
  for (const rec of listWorkspacePopoutRecords()) {
    const recovered = recoverWorkspacePopoutBounds({
      displays: listDisplayBounds(),
      displayId: rec.displayId,
      position: rec.bounds
    })
    rec.displayId = recovered.displayId
    rec.bounds = recovered.bounds
    if (!rec.window.isDestroyed()) {
      rec.window.setBounds(recovered.bounds)
    }
  }
  emitBoundsChanged()
}

export function broadcastWorkspacePopoutTheme(theme: 'dark' | 'light' | 'system'): void {
  for (const rec of listWorkspacePopoutRecords()) {
    if (!rec.window.isDestroyed()) {
      rec.window.webContents.send('workspacePopout:theme-sync', theme)
    }
  }
}

export function closeAllWorkspacePopouts(options: { redock?: boolean } = {}): void {
  const main = getMainWindowRef()
  if (options.redock && main && !main.isDestroyed()) {
    main.webContents.send('workspacePopout:redock-all')
  }
  for (const rec of listWorkspacePopoutRecords()) {
    if (!rec.window.isDestroyed()) {
      rec.window.removeAllListeners('closed')
      rec.window.close()
    }
  }
  registry.clear()
  pendingBounds.clear()
}

export function installWorkspacePopoutWindowHandler(mainWindow: BrowserWindow): void {
  mainWindow.webContents.setWindowOpenHandler((details) => handleWorkspacePopoutWindowOpen(details))

  mainWindow.webContents.on('did-create-window', (child, details) => {
    const origin = getRendererOriginSync() ?? ''
    const isBlank = details.url === 'about:blank' || details.url === ''
    const allowlisted = isBlank
      ? Boolean(parseWorkspacePopoutFrameName(details.frameName))
      : isAllowlistedWorkspacePopoutUrl(details.url, origin)
    if (!allowlisted) return
    registerCreatedPopoutWindow(child, details.frameName)
  })
}

export function resolveWorkspacePopoutUrlForRenderer(): string {
  const origin = getRendererOriginSync()
  if (!origin) return buildWorkspacePopoutUrl('http://127.0.0.1')
  return getWorkspacePopoutUrl()
}
