import { ipcMain } from 'electron'
import { CapabilityDeniedError, toIpcCapabilityError } from '../../../shared/capabilities/enforce'
import {
  LIGHTING_INTEGRATION_CAPABILITY,
  type LightingEndpoint,
  type LightingLook
} from '../../../shared/lightingControl'
import {
  isCapabilityAllowedForLiveSession,
  requireCapabilityForLiveSession
} from '../../entitlements/capabilityGate'
import { getLightingControlService } from '../../lightingControl/lightingControlService'
import { wrapHandler } from '../wrapHandler'

function requireLightingAdmin():
  | { ok: true }
  | { ok: false; response: { success: false; error: ReturnType<typeof toIpcCapabilityError> } } {
  try {
    requireCapabilityForLiveSession(LIGHTING_INTEGRATION_CAPABILITY)
    return { ok: true }
  } catch (err) {
    if (err instanceof CapabilityDeniedError) {
      return {
        ok: false,
        response: { success: false, error: toIpcCapabilityError(err.explanation) }
      }
    }
    throw err
  }
}

export function registerLightingControlHandlers(): void {
  ipcMain.handle(
    'lightingControl:getStatus',
    wrapHandler(async () => {
      const service = getLightingControlService()
      await service.ensureLoaded()
      return {
        profile: service.getProfile(),
        status: service.getStatus(),
        settingsEnabled: service.isSettingsEnabled(),
        adminAllowed: isCapabilityAllowedForLiveSession(LIGHTING_INTEGRATION_CAPABILITY)
      }
    })
  )

  ipcMain.handle(
    'lightingControl:setEnabled',
    wrapHandler(async (enabled: boolean) => {
      const gate = requireLightingAdmin()
      if (!gate.ok) return gate.response
      return getLightingControlService().setProfileEnabled(enabled === true)
    })
  )

  ipcMain.handle(
    'lightingControl:setArmed',
    wrapHandler(async (armed: boolean) => {
      const gate = requireLightingAdmin()
      if (!gate.ok) return gate.response
      return getLightingControlService().setArmed(armed === true)
    })
  )

  ipcMain.handle(
    'lightingControl:setFailSafe',
    wrapHandler(async (failSafe: 'hold' | 'release') => {
      const gate = requireLightingAdmin()
      if (!gate.ok) return gate.response
      return getLightingControlService().setFailSafe(failSafe === 'hold' ? 'hold' : 'release')
    })
  )

  ipcMain.handle(
    'lightingControl:upsertEndpoint',
    wrapHandler(async (endpoint: LightingEndpoint) => {
      const gate = requireLightingAdmin()
      if (!gate.ok) return gate.response
      return getLightingControlService().upsertEndpoint(endpoint)
    })
  )

  ipcMain.handle(
    'lightingControl:removeEndpoint',
    wrapHandler(async (endpointId: string) => {
      const gate = requireLightingAdmin()
      if (!gate.ok) return gate.response
      return getLightingControlService().removeEndpoint(String(endpointId))
    })
  )

  ipcMain.handle(
    'lightingControl:upsertLook',
    wrapHandler(async (look: LightingLook) => {
      const gate = requireLightingAdmin()
      if (!gate.ok) return gate.response
      return getLightingControlService().upsertLook(look)
    })
  )

  ipcMain.handle(
    'lightingControl:removeLook',
    wrapHandler(async (lookId: string) => {
      const gate = requireLightingAdmin()
      if (!gate.ok) return gate.response
      return getLightingControlService().removeLook(String(lookId))
    })
  )

  ipcMain.handle(
    'lightingControl:previewLook',
    wrapHandler(async (lookId: string) => getLightingControlService().previewLook(String(lookId)))
  )

  ipcMain.handle(
    'lightingControl:startTest',
    wrapHandler(async (input: { lookId: string; confirmed: boolean; durationMs?: number }) => {
      const gate = requireLightingAdmin()
      if (!gate.ok) return gate.response
      return getLightingControlService().startTest(input)
    })
  )

  ipcMain.handle(
    'lightingControl:stopTest',
    wrapHandler(async () => {
      const gate = requireLightingAdmin()
      if (!gate.ok) return gate.response
      return getLightingControlService().stopTest()
    })
  )
}
