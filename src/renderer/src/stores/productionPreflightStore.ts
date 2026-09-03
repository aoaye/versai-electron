import { create } from 'zustand'
import type { ProductionPreflightReport } from '../../../shared/preflight'
import {
  buildProductionPreflightReport,
  listAcknowledgeableWarningIds
} from '../../../shared/preflight'
import { useSettingsStore } from './settingsStore'
import { useEntitlementStore } from './entitlementStore'
import { getAudioRoutingEngine } from '../audio/audioRoutingEngine'
import { normaliseStageRouteLibrary } from '../../../shared/stageRoutes'
import { normaliseStageProfileLibrary } from '../../../shared/stageProfiles'
import type { StartServiceRunInput } from '../../../shared/serviceEvents'
import { useServiceEventStore } from './serviceEventStore'
import { useServiceFlowStore } from './serviceFlowStore'
import { projectItemsToPlanSnapshot } from '../serviceUnderstanding/planSnapshotFromProject'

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

  // Timecode / storage probes are intentionally stubbed until dedicated IPC exists.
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
    timecodeConfigured: false,
    timecodeLocked: null,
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
