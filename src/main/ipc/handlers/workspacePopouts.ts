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
import type { WorkspacePopoutPersistedMeta } from '@shared/workspacePopoutBounds'

export function registerWorkspacePopoutHandlers(): void {
  ipcMain.handle(
    'workspacePopout:getPopoutUrl',
    wrapHandler(async () => resolveWorkspacePopoutUrlForRenderer())
  )

  ipcMain.handle(
    'workspacePopout:setPendingBounds',
    // wrapHandler forwards only the invoke arguments, never the IpcMainInvokeEvent.
    wrapHandler(async (entries: WorkspacePopoutPersistedMeta[]) => {
      if (!Array.isArray(entries)) return
      setPendingWorkspacePopoutBounds(entries)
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
    wrapHandler(async (theme: 'dark' | 'light' | 'system') => {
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
