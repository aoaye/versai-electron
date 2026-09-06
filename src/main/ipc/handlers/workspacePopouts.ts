import { ipcMain } from 'electron'
import { wrapHandler } from '../wrapHandler'
import {
  broadcastWorkspacePopoutTheme,
  closeAllWorkspacePopouts,
  listWorkspacePopoutRecords,
  relocateWorkspacePopoutsForDisplayChange,
  resolveWorkspacePopoutUrlForRenderer,
  setPendingWorkspacePopoutBounds
} from '../../workspacePopoutWindows'
import { normalizePopoutsMeta } from '@shared/workspacePopoutBounds'

type PopoutTheme = 'dark' | 'light' | 'system'

const POPOUT_THEMES: readonly PopoutTheme[] = ['dark', 'light', 'system']

function isPopoutTheme(value: unknown): value is PopoutTheme {
  return typeof value === 'string' && (POPOUT_THEMES as readonly string[]).includes(value)
}

export function registerWorkspacePopoutHandlers(): void {
  ipcMain.handle(
    'workspacePopout:getPopoutUrl',
    wrapHandler(async () => resolveWorkspacePopoutUrlForRenderer())
  )

  ipcMain.handle(
    'workspacePopout:setPendingBounds',
    // wrapHandler forwards only the invoke arguments, never the IpcMainInvokeEvent.
    // Normalize at the boundary: these payloads reach window placement, so drop
    // entries with a missing group id or non-finite bounds rather than trusting them.
    wrapHandler(async (entries: unknown) => {
      const normalized = normalizePopoutsMeta(entries)
      if (!normalized) return
      setPendingWorkspacePopoutBounds(normalized)
    })
  )

  ipcMain.handle(
    'workspacePopout:list',
    wrapHandler(async () =>
      listWorkspacePopoutRecords().map((r) => ({
        groupId: r.groupId,
        displayId: r.displayId,
        bounds: r.bounds
      }))
    )
  )

  ipcMain.handle(
    'workspacePopout:broadcastTheme',
    wrapHandler(async (theme: unknown) => {
      if (!isPopoutTheme(theme)) return
      broadcastWorkspacePopoutTheme(theme)
    })
  )

  ipcMain.handle(
    'workspacePopout:relocateAll',
    wrapHandler(async () => {
      relocateWorkspacePopoutsForDisplayChange()
    })
  )

  ipcMain.handle(
    'workspacePopout:closeAll',
    wrapHandler(async (options?: { redock?: boolean }) => {
      closeAllWorkspacePopouts({ redock: options?.redock !== false })
    })
  )
}
