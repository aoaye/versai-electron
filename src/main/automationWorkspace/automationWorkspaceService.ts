/**
 * Automation workspace service (VRS-237).
 * Aggregates Local Control / MIDI / lighting / cues; dry-run + import/export.
 */

import {
  assertImportAcceptance,
  buildAutomationExportBundle,
  collectAutomationConflicts,
  drySimulateCueTick,
  previewAutomationImport,
  type AutomationDryRunCueTickResult,
  type AutomationFeedbackPath,
  type AutomationImportApplyResult,
  type AutomationImportPreview,
  type AutomationWorkspaceBundleV1,
  type AutomationWorkspaceSnapshot
} from '../../shared/automationWorkspace'
import type {
  ProductionCommandRequest,
  ProductionCommandResult
} from '../../shared/productionControl'
import { buildProductionControlRegistry } from '../../shared/productionControl'
import { MIDI_INTEGRATION_CAPABILITY } from '../../shared/midiControl'
import { LIGHTING_INTEGRATION_CAPABILITY } from '../../shared/lightingControl'
import { TIMECODE_CUES_INTEGRATION_CAPABILITY } from '../../shared/timecodeCues'
import { isCapabilityAllowedForLiveSession } from '../entitlements/capabilityGate'
import { getLocalControlService } from '../localControl/localControlService'
import { executeLocalControlCommand } from '../localControl/commandBridge'
import { getMidiControlService } from '../midiControl/midiControlService'
import { getLightingControlService } from '../lightingControl/lightingControlService'
import { getCueSchedulerService } from '../timecodeCues/cueSchedulerService'
import { getLocalControlSecurityRuntime } from '../localControl/securityRuntime'

function capabilityAllowed(key: string): boolean {
  try {
    return isCapabilityAllowedForLiveSession(key as never)
  } catch {
    return false
  }
}

function requireCapabilityOrThrow(key: string, label: string): void {
  if (!capabilityAllowed(key)) {
    throw new Error(`${label} capability is required to import that profile`)
  }
}

export class AutomationWorkspaceService {
  async getSnapshot(): Promise<AutomationWorkspaceSnapshot> {
    const lc = getLocalControlService()
    const midi = getMidiControlService()
    const lighting = getLightingControlService()
    const cues = getCueSchedulerService()

    await Promise.all([midi.ensureLoaded(), lighting.ensureLoaded(), cues.ensureLoaded()])

    const lcStatus = lc.getStatus()
    const connections = lc.getConnectionInventory()
    let pairedClientCount = 0
    try {
      const clients = await lc.listClients()
      pairedClientCount = clients.filter((c) => c.revokedAtMs == null).length
    } catch {
      pairedClientCount = 0
    }

    try {
      getLocalControlSecurityRuntime()
    } catch {
      // ignore
    }

    const midiProfile = midi.getProfile()
    const lightingProfile = lighting.getProfile()
    const lightingStatus = lighting.getStatus()
    const cuesProfile = cues.getProfile()
    const cuesStatus = cues.getStatus()

    const conflicts = collectAutomationConflicts({
      midiMappings: midiProfile.mappings,
      midiDevices: midiProfile.devices,
      lightingEndpoints: lightingProfile.endpoints,
      cueSequences: cuesProfile.sequences
    })

    const feedbackPaths: AutomationFeedbackPath[] = []
    for (const m of midiProfile.mappings) {
      if (m.feedbackEventId || m.feedbackOut || m.feedbackOutputPortId) {
        feedbackPaths.push({
          id: `midi:${m.mappingId}`,
          source: 'midi',
          title: m.label ?? m.mappingId,
          detail: [
            m.feedbackEventId ? `event ${m.feedbackEventId}` : null,
            m.feedbackOutputPortId ? `port ${m.feedbackOutputPortId}` : null,
            m.feedbackOut ? 'MIDI out configured' : null
          ]
            .filter(Boolean)
            .join(' · ')
        })
      }
    }
    const registry = buildProductionControlRegistry()
    for (const event of registry.events) {
      if (event.derivedFromState === true) {
        feedbackPaths.push({
          id: `pc:${event.id}`,
          source: 'production_control',
          title: event.title,
          detail: event.description
        })
      }
    }

    return {
      capturedAtMs: Date.now(),
      localControl: {
        settingsEnabled: lcStatus.settings.enabled === true,
        listening: lcStatus.listening === true,
        bindMode: lcStatus.settings.bindMode,
        host: lcStatus.host,
        port: lcStatus.port,
        activeConnections: lcStatus.activeConnections,
        pairedClientCount,
        authenticatedConnectionCount: connections.filter((c) => c.authenticated).length
      },
      midi: {
        settingsEnabled: midi.isSettingsEnabled(),
        profileEnabled: midiProfile.enabled,
        adminAllowed: capabilityAllowed(MIDI_INTEGRATION_CAPABILITY),
        deviceCount: midiProfile.devices.length,
        mappingCount: midiProfile.mappings.length,
        devices: midiProfile.devices.map((d) => ({
          bindingId: d.bindingId,
          role: d.role,
          matchState: d.matchState,
          nameHint: d.nameHint
        })),
        mappings: midiProfile.mappings.map((m) => ({
          mappingId: m.mappingId,
          bindingId: m.bindingId,
          commandId: m.commandId,
          label: m.label ?? null,
          feedbackEventId: m.feedbackEventId ?? null,
          feedbackOutputPortId: m.feedbackOutputPortId ?? null,
          hasFeedbackOut: m.feedbackOut != null
        }))
      },
      lighting: {
        settingsEnabled: lighting.isSettingsEnabled(),
        profileEnabled: lightingProfile.enabled,
        armed: lightingProfile.armed,
        phase: lightingStatus.phase,
        adminAllowed: capabilityAllowed(LIGHTING_INTEGRATION_CAPABILITY),
        endpointCount: lightingProfile.endpoints.length,
        lookCount: lightingProfile.looks.length,
        endpoints: lightingProfile.endpoints.map((e) => ({
          endpointId: e.endpointId,
          protocol: e.protocol,
          universe: e.universe,
          label: e.label
        })),
        looks: lightingProfile.looks.map((l) => ({
          lookId: l.lookId,
          title: l.title,
          patchCount: l.patches.length
        })),
        lastError: lightingStatus.lastError
      },
      cues: {
        settingsEnabled: cues.isSettingsEnabled(),
        profileEnabled: cuesProfile.enabled,
        armed: cuesStatus.armed,
        phase: cuesStatus.phase,
        adminAllowed: capabilityAllowed(TIMECODE_CUES_INTEGRATION_CAPABILITY),
        sequenceCount: cuesProfile.sequences.length,
        armedSequenceId: cuesStatus.armedSequenceId,
        armedServiceRunId: cuesStatus.armedServiceRunId,
        sequences: cuesProfile.sequences.map((s) => ({
          sequenceId: s.sequenceId,
          title: s.title,
          cueCount: s.cues.length,
          armed: s.armed
        })),
        lastError: cuesStatus.lastError
      },
      capabilities: {
        midiAllowed: capabilityAllowed(MIDI_INTEGRATION_CAPABILITY),
        lightingAllowed: capabilityAllowed(LIGHTING_INTEGRATION_CAPABILITY),
        timecodeCuesAllowed: capabilityAllowed(TIMECODE_CUES_INTEGRATION_CAPABILITY)
      },
      conflicts,
      feedbackPaths
    }
  }

  dryRunCommand(request: ProductionCommandRequest): ProductionCommandResult {
    return executeLocalControlCommand(request, { mode: 'dry_run' })
  }

  async dryRunCueTick(input?: {
    sequenceId?: string
    serviceUs?: number
    nowMs?: number
  }): Promise<AutomationDryRunCueTickResult> {
    const cues = getCueSchedulerService()
    await cues.ensureLoaded()
    const profile = cues.getProfile()
    const sequence =
      (input?.sequenceId
        ? profile.sequences.find((s) => s.sequenceId === input.sequenceId)
        : profile.sequences.find((s) => s.armed)) ?? profile.sequences[0]
    if (!sequence) {
      return {
        mode: 'dry_run',
        sequenceId: input?.sequenceId ?? '',
        serviceUs: input?.serviceUs ?? null,
        fires: [],
        skips: [],
        suspend: false,
        wouldExecute: []
      }
    }
    const status = cues.getStatus()
    const serviceUs = input?.serviceUs ?? status.lastServiceUs ?? 0
    // Simulate as if sequence + cues are armed (do not mutate live profile).
    const armedSequence = {
      ...sequence,
      armed: true,
      cues: sequence.cues.map((c) => ({
        ...c,
        armState:
          c.armState === 'fired' || c.armState === 'cancelled' ? c.armState : ('armed' as const)
      }))
    }
    return drySimulateCueTick({
      sequence: armedSequence,
      serviceUs,
      nowMs: input?.nowMs ?? Date.now(),
      suspended: status.suspended
    })
  }

  async exportBundle(): Promise<AutomationWorkspaceBundleV1> {
    const midi = getMidiControlService()
    const lighting = getLightingControlService()
    const cues = getCueSchedulerService()
    await Promise.all([midi.ensureLoaded(), lighting.ensureLoaded(), cues.ensureLoaded()])
    return buildAutomationExportBundle({
      midi: midi.getProfile(),
      lighting: lighting.getProfile(),
      timecodeCues: cues.getProfile(),
      nowMs: Date.now()
    })
  }

  previewImport(raw: unknown): AutomationImportPreview {
    return previewAutomationImport(raw)
  }

  async applyImport(
    raw: unknown,
    acceptedDiffIds: readonly string[],
    previewToken: string | null
  ): Promise<AutomationImportApplyResult> {
    const preview = previewAutomationImport(raw)
    const gate = assertImportAcceptance(preview, acceptedDiffIds, previewToken)
    if (!gate.ok || !preview.sanitizedBundle) return gate

    const bundle = preview.sanitizedBundle
    try {
      if (bundle.midi) requireCapabilityOrThrow(MIDI_INTEGRATION_CAPABILITY, 'MIDI')
      if (bundle.lighting) requireCapabilityOrThrow(LIGHTING_INTEGRATION_CAPABILITY, 'Lighting')
      if (bundle.timecodeCues) {
        requireCapabilityOrThrow(TIMECODE_CUES_INTEGRATION_CAPABILITY, 'Timecode cues')
      }
    } catch (err) {
      return {
        ok: false,
        appliedDiffIds: [],
        errors: [err instanceof Error ? err.message : String(err)]
      }
    }

    const midiSvc = getMidiControlService()
    const lightingSvc = getLightingControlService()
    const cuesSvc = getCueSchedulerService()
    await Promise.all([midiSvc.ensureLoaded(), lightingSvc.ensureLoaded(), cuesSvc.ensureLoaded()])

    const rollbackMidi = bundle.midi ? structuredClone(midiSvc.getProfile()) : null
    const rollbackLighting = bundle.lighting ? structuredClone(lightingSvc.getProfile()) : null
    const rollbackCues = bundle.timecodeCues ? structuredClone(cuesSvc.getProfile()) : null

    try {
      if (bundle.midi) await midiSvc.replaceProfileFromImport(bundle.midi)
      if (bundle.lighting) await lightingSvc.replaceProfileFromImport(bundle.lighting)
      if (bundle.timecodeCues) await cuesSvc.replaceProfileFromImport(bundle.timecodeCues)
    } catch (err) {
      try {
        if (rollbackMidi) await midiSvc.replaceProfileFromImport(rollbackMidi)
        if (rollbackLighting) await lightingSvc.replaceProfileFromImport(rollbackLighting)
        if (rollbackCues) await cuesSvc.replaceProfileFromImport(rollbackCues)
      } catch {
        // Best-effort restore — surface original error.
      }
      return {
        ok: false,
        appliedDiffIds: [],
        errors: [err instanceof Error ? err.message : String(err)]
      }
    }
    return gate
  }
}

let singleton: AutomationWorkspaceService | null = null

export function getAutomationWorkspaceService(): AutomationWorkspaceService {
  if (!singleton) singleton = new AutomationWorkspaceService()
  return singleton
}

export function resetAutomationWorkspaceServiceForTests(): void {
  singleton = null
}
