import { ipcMain } from 'electron'
import { wrapHandler } from '../wrapHandler'
import { getLocalControlService } from '../../localControl/localControlService'
import {
  LOCAL_CONTROL_FULL_CONTROL_SCOPES,
  LOCAL_CONTROL_READ_ONLY_SCOPES,
  normalizeLocalControlScopes,
  type LocalControlPermissionScope
} from '../../../shared/localControl'
import { getAppSettings, updateAppSettings } from '../../store'
import { mergeLocalControlSettings } from '../../../shared/localControl'

function parseScopes(raw: unknown): LocalControlPermissionScope[] {
  if (raw === 'observe' || raw === 'readonly') {
    return [...LOCAL_CONTROL_READ_ONLY_SCOPES]
  }
  if (raw === 'full') {
    return [...LOCAL_CONTROL_FULL_CONTROL_SCOPES]
  }
  return normalizeLocalControlScopes(raw)
}

export function registerLocalControlHandlers(): void {
  ipcMain.handle(
    'localControl:getStatus',
    wrapHandler(async () => {
      const service = getLocalControlService()
      return {
        ...service.getStatus(),
        connections: service.getConnectionInventory()
      }
    })
  )

  ipcMain.handle(
    'localControl:getLanExposureInfo',
    wrapHandler(async () => getLocalControlService().getLanExposureInfo())
  )

  ipcMain.handle(
    'localControl:acknowledgeLanExposure',
    wrapHandler(async () => {
      const current = getAppSettings()
      const acknowledgedAtMs = Date.now()
      const next = mergeLocalControlSettings(current.localControl, {
        lanExposureAcknowledgedAtMs: acknowledgedAtMs
      })
      updateAppSettings({ localControl: next })
      await getLocalControlService().applySettings(next)
      return getLocalControlService().getLanExposureInfo()
    })
  )

  ipcMain.handle(
    'localControl:enableLan',
    wrapHandler(async () => {
      const current = getAppSettings()
      const acknowledgedAtMs = current.localControl?.lanExposureAcknowledgedAtMs ?? null
      if (acknowledgedAtMs == null) {
        throw new Error('LAN exposure must be acknowledged before enabling LAN bind')
      }
      const next = mergeLocalControlSettings(current.localControl, {
        enabled: true,
        bindMode: 'lan',
        lanExposureAcknowledgedAtMs: acknowledgedAtMs
      })
      updateAppSettings({ localControl: next })
      await getLocalControlService().applySettings(next)
      return getLocalControlService().getStatus()
    })
  )

  ipcMain.handle(
    'localControl:disableLan',
    wrapHandler(async () => {
      const current = getAppSettings()
      const next = mergeLocalControlSettings(current.localControl, {
        bindMode: 'loopback',
        lanExposureAcknowledgedAtMs: null
      })
      updateAppSettings({ localControl: next })
      await getLocalControlService().applySettings(next)
      return getLocalControlService().getStatus()
    })
  )

  ipcMain.handle(
    'localControl:startPairing',
    wrapHandler(
      async (input?: {
        scopes?: unknown
        ttlMs?: number
        displayNameHint?: string
        credentialExpiresAtMs?: number | null
      }) => {
        const scopes = parseScopes(input?.scopes ?? 'full')
        return getLocalControlService().startPairing({
          scopes,
          ttlMs: input?.ttlMs,
          displayNameHint: input?.displayNameHint,
          credentialExpiresAtMs: input?.credentialExpiresAtMs
        })
      }
    )
  )

  ipcMain.handle(
    'localControl:cancelPairing',
    wrapHandler(async () => {
      getLocalControlService().cancelPairing()
    })
  )

  ipcMain.handle(
    'localControl:listClients',
    wrapHandler(async () => getLocalControlService().listClients())
  )

  ipcMain.handle(
    'localControl:revokeClient',
    wrapHandler(async (clientId: string) => getLocalControlService().revokeClient(clientId))
  )

  ipcMain.handle(
    'localControl:revokeAll',
    wrapHandler(async () => getLocalControlService().revokeAllClients())
  )

  ipcMain.handle(
    'localControl:getAudit',
    wrapHandler(async (limit?: number) => getLocalControlService().getAudit(limit ?? 100))
  )
}
