import { BrowserWindow, ipcMain, type IpcMainInvokeEvent } from 'electron'
import {
  getEntitlementResolver,
  getEntitlementSnapshot,
  refreshEntitlements,
  selectEntitlementProvider,
  setEntitlementContext,
  setEntitlementFixtureScenario,
  areEntitlementFixturesAllowed,
  subscribeEntitlementSnapshot
} from '../../entitlements/entitlementService'
import { isCapabilityAllowedForLiveSession } from '../../entitlements/capabilityGate'
import {
  getRunCapabilityDeferredChange,
  refreshRunCapabilityDeferredFromCurrent,
  subscribeRunCapabilityDeferred
} from '../../entitlements/runCapabilityFreeze'
import { getNdiOutputService } from '../../ndi/ndiOutputService'
import { isOperatorWebContents } from '../../stageRuntime/stageRuntimeService'
import {
  EntitlementProviderError,
  isFixtureEntitlementScenario
} from '../../../shared/entitlements'
import type {
  EntitlementProviderKind,
  EntitlementSubjectContext
} from '../../../shared/entitlements'
import { NDI_INTEGRATION_CAPABILITY } from '../../../shared/ndi'

function unauthorized(): { success: false; error: { message: string; code?: string } } {
  return { success: false, error: { message: 'Unauthorized' } }
}

function fail(err: unknown): { success: false; error: { message: string; code?: string } } {
  if (err instanceof EntitlementProviderError) {
    return { success: false, error: { message: err.message, code: err.code } }
  }
  return {
    success: false,
    error: { message: err instanceof Error ? err.message : 'Entitlement error' }
  }
}

function normalizeContext(raw: unknown): EntitlementSubjectContext {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null)
  return {
    accountId: str(o.accountId),
    organizationId: str(o.organizationId),
    locationId: str(o.locationId),
    deviceId: str(o.deviceId)
  }
}

function syncDomainCapabilities(): void {
  try {
    // Sticky-allow while an ACTIVE run freeze holds NDI ALLOWED (VRS-188).
    getNdiOutputService().setCapability(
      isCapabilityAllowedForLiveSession(NDI_INTEGRATION_CAPABILITY)
    )
  } catch {
    // NDI service may not be ready in some test harnesses.
  }
}

function broadcast(): void {
  const snapshot = getEntitlementSnapshot()
  refreshRunCapabilityDeferredFromCurrent(snapshot.decisions)
  syncDomainCapabilities()
  const deferred = getRunCapabilityDeferredChange()
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send('entitlements:changed', snapshot)
      win.webContents.send('entitlements:runDeferredChanged', deferred)
    }
  }
}

export function registerEntitlementHandlers(): void {
  syncDomainCapabilities()
  subscribeEntitlementSnapshot(() => broadcast())
  subscribeRunCapabilityDeferred(() => {
    // Re-broadcast deferred without full entitlement refresh.
    const deferred = getRunCapabilityDeferredChange()
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        win.webContents.send('entitlements:runDeferredChanged', deferred)
      }
    }
  })

  ipcMain.handle('entitlements:getSnapshot', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorWebContents(event.sender)) return unauthorized()
    return { success: true, data: getEntitlementSnapshot() }
  })

  ipcMain.handle('entitlements:getRunDeferredChange', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorWebContents(event.sender)) return unauthorized()
    return { success: true, data: getRunCapabilityDeferredChange() }
  })

  ipcMain.handle('entitlements:refresh', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorWebContents(event.sender)) return unauthorized()
    try {
      const data = await refreshEntitlements()
      return { success: true, data }
    } catch (err) {
      return fail(err)
    }
  })

  ipcMain.handle('entitlements:setContext', async (event: IpcMainInvokeEvent, raw: unknown) => {
    if (!isOperatorWebContents(event.sender)) return unauthorized()
    try {
      const data = await setEntitlementContext(normalizeContext(raw))
      return { success: true, data }
    } catch (err) {
      return fail(err)
    }
  })

  ipcMain.handle(
    'entitlements:selectProvider',
    async (event: IpcMainInvokeEvent, kind: unknown) => {
      if (!isOperatorWebContents(event.sender)) return unauthorized()
      try {
        if (kind !== 'core' && kind !== 'fixture' && kind !== 'hosted') {
          return fail(new EntitlementProviderError('invalid_context', 'Unknown provider kind'))
        }
        if (kind === 'fixture' && !areEntitlementFixturesAllowed()) {
          return fail(
            new EntitlementProviderError(
              'fixture_forbidden',
              'Fixture entitlement providers are disabled in packaged builds'
            )
          )
        }
        selectEntitlementProvider(kind as EntitlementProviderKind)
        const data = await refreshEntitlements()
        return { success: true, data }
      } catch (err) {
        return fail(err)
      }
    }
  )

  ipcMain.handle(
    'entitlements:setFixtureScenario',
    async (event: IpcMainInvokeEvent, scenario: unknown) => {
      if (!isOperatorWebContents(event.sender)) return unauthorized()
      try {
        if (!areEntitlementFixturesAllowed()) {
          return fail(
            new EntitlementProviderError(
              'fixture_forbidden',
              'Fixture entitlement providers are disabled in packaged builds'
            )
          )
        }
        if (!isFixtureEntitlementScenario(scenario)) {
          return fail(
            new EntitlementProviderError('invalid_context', 'Unknown fixture entitlement scenario')
          )
        }
        setEntitlementFixtureScenario(scenario)
        // Ensure fixture provider is selected when scenarios are applied.
        selectEntitlementProvider('fixture')
        const data = await refreshEntitlements()
        return { success: true, data }
      } catch (err) {
        return fail(err)
      }
    }
  )

  ipcMain.handle('entitlements:getProviderKind', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorWebContents(event.sender)) return unauthorized()
    return { success: true, data: getEntitlementResolver().getProviderKind() }
  })

  ipcMain.handle('entitlements:fixturesAllowed', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorWebContents(event.sender)) return unauthorized()
    return { success: true, data: areEntitlementFixturesAllowed() }
  })
}
