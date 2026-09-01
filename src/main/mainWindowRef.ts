import type { BrowserWindow } from 'electron'

let mainWindow: BrowserWindow | null = null

export function setMainWindowRef(win: BrowserWindow | null): void {
  mainWindow = win
}

export function getMainWindowRef(): BrowserWindow | null {
  return mainWindow
}
