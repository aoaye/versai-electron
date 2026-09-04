import { ipcMain } from 'electron'
import { CapabilityDeniedError, toIpcCapabilityError } from '../../../shared/capabilities/enforce'
import { MIDI_INTEGRATION_CAPABILITY } from '../../../shared/midiControl'
import type { MidiPortSnapshot } from '../../../shared/midiControl'
import {
  isCapabilityAllowedForLiveSession,
  requireCapabilityForLiveSession
} from '../../entitlements/capabilityGate'
import {
  getMidiControlService,
  type MidiConfirmLearnInput,
  type MidiIngestInput
} from '../../midiControl/midiControlService'
import { wrapHandler } from '../wrapHandler'

function requireMidiAdmin():
  | { ok: true }
  | { ok: false; response: { success: false; error: ReturnType<typeof toIpcCapabilityError> } } {
  try {
    requireCapabilityForLiveSession(MIDI_INTEGRATION_CAPABILITY)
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

export function registerMidiControlHandlers(): void {
  ipcMain.handle(
    'midiControl:getStatus',
    wrapHandler(async () => {
      const service = getMidiControlService()
      await service.ensureLoaded()
      return {
        profile: service.getProfile(),
        learnActive: service.isLearnActive(),
        pendingCapture: service.getPendingLearnCapture(),
        adminAllowed: isCapabilityAllowedForLiveSession(MIDI_INTEGRATION_CAPABILITY),
        settingsEnabled: service.isSettingsEnabled()
      }
    })
  )

  ipcMain.handle(
    'midiControl:syncPorts',
    wrapHandler(async (ports: MidiPortSnapshot[]) => {
      const service = getMidiControlService()
      return service.syncPorts(Array.isArray(ports) ? ports : [])
    })
  )

  ipcMain.handle(
    'midiControl:setEnabled',
    wrapHandler(async (enabled: boolean) => {
      const gate = requireMidiAdmin()
      if (!gate.ok) return gate.response
      const service = getMidiControlService()
      return service.setProfileEnabled(enabled === true)
    })
  )

  ipcMain.handle(
    'midiControl:startLearn',
    wrapHandler(async () => {
      const gate = requireMidiAdmin()
      if (!gate.ok) return gate.response
      getMidiControlService().startLearn()
      return { learnActive: true }
    })
  )

  ipcMain.handle(
    'midiControl:cancelLearn',
    wrapHandler(async () => {
      getMidiControlService().cancelLearn()
      return { learnActive: false }
    })
  )

  ipcMain.handle(
    'midiControl:confirmLearn',
    wrapHandler(async (input: MidiConfirmLearnInput) => {
      const gate = requireMidiAdmin()
      if (!gate.ok) return gate.response
      return getMidiControlService().confirmLearn(input)
    })
  )

  ipcMain.handle(
    'midiControl:removeMapping',
    wrapHandler(async (mappingId: string) => {
      const gate = requireMidiAdmin()
      if (!gate.ok) return gate.response
      return getMidiControlService().removeMapping(String(mappingId))
    })
  )

  ipcMain.handle(
    'midiControl:attachDevice',
    wrapHandler(
      async (input: {
        bindingId: string
        portId: string
        nameHint?: string | null
        manufacturerHint?: string | null
      }) => {
        const gate = requireMidiAdmin()
        if (!gate.ok) return gate.response
        return getMidiControlService().attachDevice(input)
      }
    )
  )

  ipcMain.handle(
    'midiControl:ingest',
    wrapHandler(async (input: MidiIngestInput) => getMidiControlService().ingest(input))
  )
}
