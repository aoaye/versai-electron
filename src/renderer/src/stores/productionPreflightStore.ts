import { create } from 'zustand'
import type { ProductionPreflightReport } from '../../../shared/preflight'
import {
  buildProductionPreflightReport,
  listAcknowledgeableWarningIds
} from '../../../shared/preflight'
import { useSettingsStore } from './settingsStore'
import { useEntitlementStore } from './entitlementStore'
import { useTimeCodeDiagnosticsStore } from './timeCodeDiagnosticsStore'
import { getAudioRoutingEngine } from '../audio/audioRoutingEngine'
import { normaliseStageRouteLibrary } from '../../../shared/stageRoutes'
import { normaliseStageProfileLibrary } from '../../../shared/stageProfiles'
import type { StartServiceRunInput } from '../../../shared/serviceEvents'
import { useServiceEventStore } from './serviceEventStore'
import { useServiceFlowStore } from './serviceFlowStore'
import { projectItemsToPlanSnapshot } from '../serviceUnderstanding/planSnapshotFromProject'
import { MIDI_INTEGRATION_CAPABILITY } from '../../../shared/midiControl'
import { LIGHTING_INTEGRATION_CAPABILITY } from '../../../shared/lightingControl'
import { TIMECODE_CUES_INTEGRATION_CAPABILITY } from '../../../shared/timecodeCues'

interface ProductionPreflightState {
  open: boolean
  report: ProductionPreflightReport | null
  busy: boolean
  pendingTitle: string | null
  pendingPlanId: string | null
  openForStart: (title: string, planId: string | null) => void
  openAnytime: () => void
  close: () => void
  refresh: () => Promise<void>
  confirmStart: () => Promise<boolean>
}

function decisionAllowed(
  decisions: Readonly<Record<string, { outcome?: string }>>,
  key: string
): boolean | null {
  const d = decisions[key]
  if (!d) return null
  return d.outcome === 'ALLOWED'
}

async function collectReport(): Promise<ProductionPreflightReport> {
  const settings = useSettingsStore.getState()
  const entitlementSnap = useEntitlementStore.getState().snapshot
  const decisions = entitlementSnap.decisions
  const profiles = normaliseStageProfileLibrary(settings.stageProfiles)
  const routes = settings.stageRoutes
    ? normaliseStageRouteLibrary(settings.stageRoutes, profiles.activeProfileId)
    : null

  let ndiStatus: import('../../../shared/ndi').NdiRuntimeStatus | null = null
  try {
    const res = await window.api.ndi?.getStatus()
    if (res?.success && res.data) ndiStatus = res.data
  } catch {
    ndiStatus = null
  }

  const audioLib = settings.audioRouting
  const audioConfigured = Boolean(audioLib?.profiles?.some((p) => p.enabled))

  // Time code lock from diagnostics (VRS-175 / VRS-237 unstub).
  const tcDiag = useTimeCodeDiagnosticsStore.getState()
  const ltcEnabled = settings.ltcEnabled === true
  const mtcEnabled = settings.mtcEnabled === true
  const timecodeConfigured = ltcEnabled || mtcEnabled
  let timecodeLocked: boolean | null = null
  if (timecodeConfigured) {
    const states = [
      ltcEnabled ? tcDiag.ltc.state : null,
      mtcEnabled ? tcDiag.mtc.state : null
    ].filter((s): s is NonNullable<typeof s> => s != null && s !== 'DISABLED')
    if (states.length === 0) {
      timecodeLocked = false
    } else {
      timecodeLocked = states.some((s) => s === 'LOCKED' || s === 'FREEWHEEL')
    }
  }

  // Automation subsystem probes — fail soft like NDI (settings strips may not be on SettingsState).
  let localControlConfigured = false
  let localControlListening: boolean | null = null
  try {
    const res = await window.api.localControl?.getStatus()
    if (res?.success && res.data && typeof res.data === 'object') {
      const data = res.data as { listening?: boolean; settings?: { enabled?: boolean } }
      localControlConfigured = data.settings?.enabled === true
      if (typeof data.listening === 'boolean') localControlListening = data.listening
    }
  } catch {
    localControlListening = null
  }

  let midiConfigured = false
  let midiCapabilityAllowed = decisionAllowed(decisions, MIDI_INTEGRATION_CAPABILITY)
  let midiDeviceIssue: string | null = null
  try {
    const res = await window.api.midiControl?.getStatus()
    if (res?.success && res.data && typeof res.data === 'object') {
      const data = res.data as {
        settingsEnabled?: boolean
        profile?: { enabled?: boolean; devices?: Array<{ matchState?: string }> }
        adminAllowed?: boolean
      }
      midiConfigured = data.settingsEnabled === true || data.profile?.enabled === true
      if (typeof data.adminAllowed === 'boolean') midiCapabilityAllowed = data.adminAllowed
      const ambiguous = (data.profile?.devices ?? []).filter((d) => d.matchState === 'ambiguous')
      if (ambiguous.length > 0) {
        midiDeviceIssue = `${ambiguous.length} MIDI device binding(s) are ambiguous — bind explicitly.`
      }
    }
  } catch {
    // leave defaults
  }

  let lightingConfigured = false
  let lightingCapabilityAllowed = decisionAllowed(decisions, LIGHTING_INTEGRATION_CAPABILITY)
  let lightingPhase: string | null = null
  let lightingLastError: string | null = null
  try {
    const res = await window.api.lightingControl?.getStatus()
    if (res?.success && res.data && typeof res.data === 'object') {
      const data = res.data as {
        settingsEnabled?: boolean
        profile?: { enabled?: boolean }
        status?: { phase?: string; lastError?: string | null }
        adminAllowed?: boolean
      }
      lightingConfigured = data.settingsEnabled === true || data.profile?.enabled === true
      if (typeof data.adminAllowed === 'boolean') lightingCapabilityAllowed = data.adminAllowed
      lightingPhase = data.status?.phase ?? null
      lightingLastError = data.status?.lastError ?? null
    }
  } catch {
    // leave defaults
  }

  let timecodeCuesConfigured = false
  let timecodeCuesCapabilityAllowed = decisionAllowed(
    decisions,
    TIMECODE_CUES_INTEGRATION_CAPABILITY
  )
  let timecodeCuesPhase: string | null = null
  let timecodeCuesLastError: string | null = null
  try {
    const res = await window.api.timecodeCues?.getStatus()
    if (res?.success && res.data && typeof res.data === 'object') {
      const data = res.data as {
        settingsEnabled?: boolean
        profile?: { enabled?: boolean }
        status?: { phase?: string; lastError?: string | null }
        adminAllowed?: boolean
      }
      timecodeCuesConfigured = data.settingsEnabled === true || data.profile?.enabled === true
      if (typeof data.adminAllowed === 'boolean') {
        timecodeCuesCapabilityAllowed = data.adminAllowed
      }
      timecodeCuesPhase = data.status?.phase ?? null
      timecodeCuesLastError = data.status?.lastError ?? null
    }
  } catch {
    // leave defaults
  }

  return buildProductionPreflightReport({
    nowMs: Date.now(),
    stageRoutes: routes,
    stageEnabled:
      Boolean(settings.outputs?.stage?.enabled) ||
      (routes ? routes.routes.some((r) => r.enabled) : false),
    audienceDisplayAssigned: settings.outputs?.audience?.displayId !== undefined,
    audienceEnabled: Boolean(settings.outputs?.audience?.enabled),
    ndiConfigured: Boolean(settings.ndi?.enabled),
    ndiStatus,
    audioConfigured,
    audioStatus: audioConfigured ? getAudioRoutingEngine().getStatus() : null,
    recordingEnabledDefault: settings.recordingEnabledDefault === true,
    recordingRetentionDays: settings.recordingRetentionDays ?? 30,
    recordingMaxGb: settings.recordingMaxGb ?? 20,
    recordingUsedBytes: null,
    recordingStorageWritable: null,
    transcriptRetentionMode:
      settings.transcriptRetentionMode === 'SESSION_ONLY' ||
      settings.transcriptRetentionMode === 'SAVE_LOCAL'
        ? settings.transcriptRetentionMode
        : 'OFF',
    transcriptRetentionDays: settings.transcriptRetentionDays ?? 30,
    timecodeConfigured,
    timecodeLocked,
    localControlConfigured,
    localControlListening,
    midiConfigured,
    midiCapabilityAllowed,
    midiDeviceIssue,
    lightingConfigured,
    lightingCapabilityAllowed,
    lightingPhase,
    lightingLastError,
    timecodeCuesConfigured,
    timecodeCuesCapabilityAllowed,
    timecodeCuesPhase,
    timecodeCuesLastError,
    decisions,
    entitlementSnapshot: {
      product: entitlementSnap.product,
      status: entitlementSnap.status,
      errorCode: entitlementSnap.errorCode,
      errorDetail: entitlementSnap.errorDetail,
      issuedAtMs: entitlementSnap.issuedAtMs,
      refreshAtMs: entitlementSnap.refreshAtMs,
      offlineValidUntilMs: entitlementSnap.offlineValidUntilMs,
      context: entitlementSnap.context
    }
  })
}

export const useProductionPreflightStore = create<ProductionPreflightState>((set, get) => ({
  open: false,
  report: null,
  busy: false,
  pendingTitle: null,
  pendingPlanId: null,

  openForStart: (title, planId) => {
    set({ open: true, pendingTitle: title, pendingPlanId: planId })
    void get().refresh()
  },

  openAnytime: () => {
    set({ open: true, pendingTitle: null, pendingPlanId: null })
    void get().refresh()
  },

  close: () => {
    if (get().busy) return
    set({ open: false, report: null, pendingTitle: null, pendingPlanId: null })
  },

  refresh: async () => {
    const report = await collectReport()
    set({ report })
  },

  confirmStart: async () => {
    const { pendingTitle, pendingPlanId, report } = get()
    if (!pendingTitle || !report) return false
    set({ busy: true })
    try {
      const warningIds = listAcknowledgeableWarningIds(report)
      const items = useServiceFlowStore.getState().items
      const planSnapshot = projectItemsToPlanSnapshot(items, pendingPlanId)
      const input: StartServiceRunInput = {
        title: pendingTitle,
        planId: pendingPlanId,
        startSource: 'EXPLICIT',
        preflight: {
          completed: true,
          acknowledgedWarningIds: warningIds
        },
        planSnapshot
      }
      const run = await useServiceEventStore.getState().startRun(input)
      if (!run) return false
      set({ open: false, report: null, pendingTitle: null, pendingPlanId: null })
      return true
    } finally {
      set({ busy: false })
    }
  }
}))
