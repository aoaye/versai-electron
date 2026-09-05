import { ipcMain } from 'electron'
import { CapabilityDeniedError, toIpcCapabilityError } from '../../../shared/capabilities/enforce'
import {
  TIMECODE_CUES_INTEGRATION_CAPABILITY,
  type CueSequence
} from '../../../shared/timecodeCues'
import {
  isCapabilityAllowedForLiveSession,
  requireCapabilityForLiveSession
} from '../../entitlements/capabilityGate'
import { getCueSchedulerService } from '../../timecodeCues/cueSchedulerService'
import { wrapHandler } from '../wrapHandler'

function requireCueAdmin():
  | { ok: true }
  | { ok: false; response: { success: false; error: ReturnType<typeof toIpcCapabilityError> } } {
  try {
    requireCapabilityForLiveSession(TIMECODE_CUES_INTEGRATION_CAPABILITY)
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

export function registerTimecodeCuesHandlers(): void {
  ipcMain.handle(
    'timecodeCues:getStatus',
    wrapHandler(async () => {
      const service = getCueSchedulerService()
      await service.ensureLoaded()
      return {
        profile: service.getProfile(),
        status: service.getStatus(),
        settingsEnabled: service.isSettingsEnabled(),
        adminAllowed: isCapabilityAllowedForLiveSession(TIMECODE_CUES_INTEGRATION_CAPABILITY)
      }
    })
  )

  ipcMain.handle(
    'timecodeCues:setEnabled',
    wrapHandler(async (enabled: boolean) => {
      const gate = requireCueAdmin()
      if (!gate.ok) return gate.response
      return getCueSchedulerService().setProfileEnabled(enabled === true)
    })
  )

  ipcMain.handle(
    'timecodeCues:armSequence',
    wrapHandler(async (input: { sequenceId: string; serviceRunId: string }) => {
      const gate = requireCueAdmin()
      if (!gate.ok) return gate.response
      const service = getCueSchedulerService()
      await service.ensureLoaded()
      return service.executeValidated(
        {
          commandId: 'cue.arm_sequence',
          params: {
            sequenceId: String(input.sequenceId),
            serviceRunId: String(input.serviceRunId)
          },
          target: { kind: 'none', id: null },
          idempotencyKey: null,
          correlationId: `ipc-arm-${Date.now()}`,
          source: 'manual',
          issuedAtMs: Date.now(),
          cancelTokenId: null
        },
        {
          id: 'cue.arm_sequence',
          kind: 'command',
          title: '',
          description: '',
          params: [],
          targetKinds: ['none'],
          capabilityKey: TIMECODE_CUES_INTEGRATION_CAPABILITY,
          liveSafetyClass: 'admin',
          idempotency: 'optional',
          repeatable: true,
          domainAction: null,
          emitsFacts: []
        }
      )
    })
  )

  ipcMain.handle(
    'timecodeCues:disarmSequence',
    wrapHandler(async (sequenceId?: string) => {
      const gate = requireCueAdmin()
      if (!gate.ok) return gate.response
      const service = getCueSchedulerService()
      await service.ensureLoaded()
      return service.executeValidated(
        {
          commandId: 'cue.disarm_sequence',
          params: sequenceId ? { sequenceId: String(sequenceId) } : {},
          target: { kind: 'none', id: null },
          idempotencyKey: null,
          correlationId: `ipc-disarm-${Date.now()}`,
          source: 'manual',
          issuedAtMs: Date.now(),
          cancelTokenId: null
        },
        {
          id: 'cue.disarm_sequence',
          kind: 'command',
          title: '',
          description: '',
          params: [],
          targetKinds: ['none'],
          capabilityKey: TIMECODE_CUES_INTEGRATION_CAPABILITY,
          liveSafetyClass: 'admin',
          idempotency: 'optional',
          repeatable: true,
          domainAction: null,
          emitsFacts: []
        }
      )
    })
  )

  ipcMain.handle(
    'timecodeCues:upsertSequence',
    wrapHandler(async (sequence: CueSequence) => {
      const gate = requireCueAdmin()
      if (!gate.ok) return gate.response
      return getCueSchedulerService().upsertSequence(sequence)
    })
  )

  ipcMain.handle(
    'timecodeCues:removeSequence',
    wrapHandler(async (sequenceId: string) => {
      const gate = requireCueAdmin()
      if (!gate.ok) return gate.response
      return getCueSchedulerService().removeSequence(String(sequenceId))
    })
  )
}
