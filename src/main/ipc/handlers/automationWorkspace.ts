import { ipcMain } from 'electron'
import { CapabilityDeniedError, toIpcCapabilityError } from '../../../shared/capabilities/enforce'
import {
  MIDI_INTEGRATION_CAPABILITY,
  LIGHTING_INTEGRATION_CAPABILITY,
  TIMECODE_CUES_INTEGRATION_CAPABILITY
} from '../../../shared/capabilities'
import type { ProductionCommandRequest } from '../../../shared/productionControl'
import {
  isCapabilityAllowedForLiveSession,
  requireCapabilityForLiveSession
} from '../../entitlements/capabilityGate'
import { getAutomationWorkspaceService } from '../../automationWorkspace/automationWorkspaceService'
import { wrapHandler } from '../wrapHandler'

function requireAnyAutomationAdmin():
  | { ok: true }
  | { ok: false; response: { success: false; error: ReturnType<typeof toIpcCapabilityError> } } {
  const keys = [
    MIDI_INTEGRATION_CAPABILITY,
    LIGHTING_INTEGRATION_CAPABILITY,
    TIMECODE_CUES_INTEGRATION_CAPABILITY
  ] as const
  for (const key of keys) {
    try {
      requireCapabilityForLiveSession(key)
      return { ok: true }
    } catch (err) {
      if (!(err instanceof CapabilityDeniedError)) throw err
    }
  }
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

export function registerAutomationWorkspaceHandlers(): void {
  ipcMain.handle(
    'automationWorkspace:getSnapshot',
    wrapHandler(async () => {
      const snapshot = await getAutomationWorkspaceService().getSnapshot()
      return {
        ...snapshot,
        adminAllowed:
          isCapabilityAllowedForLiveSession(MIDI_INTEGRATION_CAPABILITY) ||
          isCapabilityAllowedForLiveSession(LIGHTING_INTEGRATION_CAPABILITY) ||
          isCapabilityAllowedForLiveSession(TIMECODE_CUES_INTEGRATION_CAPABILITY)
      }
    })
  )

  ipcMain.handle(
    'automationWorkspace:dryRunCommand',
    wrapHandler(async (request: ProductionCommandRequest) =>
      getAutomationWorkspaceService().dryRunCommand(request)
    )
  )

  ipcMain.handle(
    'automationWorkspace:dryRunCueTick',
    wrapHandler(async (input?: { sequenceId?: string; serviceUs?: number; nowMs?: number }) =>
      getAutomationWorkspaceService().dryRunCueTick(input)
    )
  )

  ipcMain.handle(
    'automationWorkspace:exportBundle',
    wrapHandler(async () => getAutomationWorkspaceService().exportBundle())
  )

  ipcMain.handle(
    'automationWorkspace:previewImport',
    wrapHandler(async (raw: unknown) => getAutomationWorkspaceService().previewImport(raw))
  )

  ipcMain.handle(
    'automationWorkspace:applyImport',
    wrapHandler(
      async (input: { raw: unknown; acceptedDiffIds: string[]; previewToken?: string | null }) => {
        const gate = requireAnyAutomationAdmin()
        if (!gate.ok) return gate.response
        // Per-subsystem entitlement is enforced inside applyImport before writes.
        return getAutomationWorkspaceService().applyImport(
          input?.raw,
          Array.isArray(input?.acceptedDiffIds) ? input.acceptedDiffIds : [],
          typeof input?.previewToken === 'string' ? input.previewToken : null
        )
      }
    )
  )
}
