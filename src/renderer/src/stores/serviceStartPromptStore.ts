import { create } from 'zustand'
import { startServiceSession } from '../live/serviceLifecycle'
import { projectItemsToPlanSnapshot } from '../serviceUnderstanding/planSnapshotFromProject'
import { useServiceEventStore } from './serviceEventStore'
import { useServiceFlowStore } from './serviceFlowStore'
import { useServiceRecordingStore } from './serviceRecordingStore'
import { useSettingsStore } from './settingsStore'

export type ServiceStartPromptTrigger =
  | 'explicit'
  | 'auto-live'
  | 'auto-transcription'
  | 'record-audio'

export interface OpenServiceStartPromptOptions {
  trigger: ServiceStartPromptTrigger
  title?: string
  planId?: string | null
  defaultRecord?: boolean
}

interface ServiceStartPromptState {
  open: boolean
  trigger: ServiceStartPromptTrigger | null
  pendingTitle: string
  pendingPlanId: string | null
  recordAudio: boolean
  dontAskAgain: boolean
  busy: boolean
  error: string | null

  openPrompt: (opts: OpenServiceStartPromptOptions) => void
  setPendingTitle: (value: string) => void
  setRecordAudio: (record: boolean) => void
  setDontAskAgain: (dontAsk: boolean) => void
  close: () => void
  confirm: () => Promise<boolean>
}

export const useServiceStartPromptStore = create<ServiceStartPromptState>((set, get) => ({
  open: false,
  trigger: null,
  pendingTitle: 'Untitled service',
  pendingPlanId: null,
  recordAudio: false,
  dontAskAgain: false,
  busy: false,
  error: null,

  openPrompt: (opts) => {
    const eventStore = useServiceEventStore.getState()
    const settings = useSettingsStore.getState()
    const title = opts.title?.trim() || eventStore.planTitleHint?.trim() || 'Untitled service'
    const planId = opts.planId !== undefined ? opts.planId : (eventStore.planIdHint ?? null)
    const defaultRecord =
      opts.defaultRecord !== undefined
        ? opts.defaultRecord
        : opts.trigger === 'record-audio'
          ? true
          : settings.recordingEnabledDefault === true

    set({
      open: true,
      trigger: opts.trigger,
      pendingTitle: title,
      pendingPlanId: planId,
      recordAudio: defaultRecord,
      dontAskAgain: false,
      busy: false,
      error: null
    })
  },

  setPendingTitle: (pendingTitle) => set({ pendingTitle }),
  setRecordAudio: (recordAudio) => set({ recordAudio }),
  setDontAskAgain: (dontAskAgain) => set({ dontAskAgain }),

  close: () => {
    if (get().busy) return
    set({ open: false, trigger: null, dontAskAgain: false, error: null })
  },

  confirm: async () => {
    const { trigger, pendingTitle, pendingPlanId, recordAudio, dontAskAgain, busy } = get()
    if (busy || !pendingTitle.trim()) return false

    set({ busy: true, error: null })
    try {
      if (dontAskAgain && trigger !== 'record-audio') {
        void useSettingsStore.getState().updateSettings({ promptBeforeAutoStartService: false })
      }

      const openRun = useServiceEventStore.getState().openRun
      if (openRun?.status === 'ACTIVE') {
        if (recordAudio) {
          const started = await useServiceRecordingStore.getState().startRecording(true)
          if (!started) {
            const err =
              useServiceRecordingStore.getState().lastError ?? 'Could not start audio recording.'
            set({ busy: false, error: err })
            return false
          }
        }
        set({ open: false, trigger: null, dontAskAgain: false, busy: false, error: null })
        return true
      }

      const items = useServiceFlowStore.getState().items
      const planSnapshot = projectItemsToPlanSnapshot(items, pendingPlanId)
      const startSource =
        trigger === 'record-audio'
          ? 'RECORDING'
          : trigger === 'auto-live'
            ? 'FIRST_LIVE'
            : trigger === 'auto-transcription'
              ? 'TRANSCRIPTION'
              : 'EXPLICIT'

      const run = await startServiceSession({
        title: pendingTitle.trim(),
        planId: pendingPlanId,
        startSource,
        planSnapshot,
        record: recordAudio
      })
      if (!run) {
        set({
          busy: false,
          error: useServiceEventStore.getState().lastError ?? 'Could not start service.'
        })
        return false
      }
      if (recordAudio && useServiceRecordingStore.getState().lastError) {
        set({
          busy: false,
          error:
            useServiceRecordingStore.getState().lastError ??
            'Service started, but audio recording failed to start.'
        })
        return false
      }

      set({ open: false, trigger: null, dontAskAgain: false, busy: false, error: null })
      return true
    } catch (err) {
      set({
        busy: false,
        error: err instanceof Error ? err.message : 'Could not start service.'
      })
      return false
    }
  }
}))
