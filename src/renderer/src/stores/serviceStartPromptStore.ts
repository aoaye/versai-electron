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
  backfill: ((runId: string) => void) | null
  open: boolean
  trigger: ServiceStartPromptTrigger | null
  pendingTitle: string
  pendingPlanId: string | null
  recordAudio: boolean
  saveTranscript: boolean
  saveTranscriptTouched: boolean
  dontAskAgain: boolean
  busy: boolean
  error: string | null

  openPrompt: (opts: OpenServiceStartPromptOptions) => void
  setPendingTitle: (value: string) => void
  setRecordAudio: (record: boolean) => void
  setSaveTranscript: (save: boolean) => void
  setDontAskAgain: (dontAsk: boolean) => void
  close: () => void
  confirm: () => Promise<boolean>
}

export const useServiceStartPromptStore = create<ServiceStartPromptState>((set, get) => ({
  backfill: null,
  open: false,
  trigger: null,
  pendingTitle: 'Untitled service',
  pendingPlanId: null,
  recordAudio: false,
  saveTranscript: false,
  saveTranscriptTouched: false,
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
    const defaultSaveTranscript =
      settings.transcriptRetentionMode === 'SAVE_LOCAL' ||
      (defaultRecord && settings.transcriptRetentionMode !== 'SESSION_ONLY')

    set({
      open: true,
      trigger: opts.trigger,
      pendingTitle: title,
      pendingPlanId: planId,
      recordAudio: defaultRecord,
      saveTranscript: defaultSaveTranscript,
      saveTranscriptTouched: false,
      dontAskAgain: false,
      busy: false,
      error: null
    })
  },

  setPendingTitle: (pendingTitle) => set({ pendingTitle }),
  setRecordAudio: (recordAudio) =>
    set((state) => {
      if (state.saveTranscriptTouched) return { recordAudio }
      const settings = useSettingsStore.getState()
      return {
        recordAudio,
        saveTranscript:
          settings.transcriptRetentionMode === 'SAVE_LOCAL' ||
          (recordAudio && settings.transcriptRetentionMode !== 'SESSION_ONLY')
      }
    }),
  setSaveTranscript: (saveTranscript) => set({ saveTranscript, saveTranscriptTouched: true }),
  setDontAskAgain: (dontAskAgain) => set({ dontAskAgain }),

  close: () => {
    if (get().busy) return
    set({ open: false, trigger: null, backfill: null, dontAskAgain: false, error: null })
  },

  confirm: async () => {
    const {
      trigger,
      pendingTitle,
      pendingPlanId,
      recordAudio,
      saveTranscript,
      saveTranscriptTouched,
      dontAskAgain,
      busy
    } = get()
    if (busy || !pendingTitle.trim()) return false

    const complete = (runId: string): boolean => {
      const { backfill } = get()
      set({
        open: false,
        trigger: null,
        backfill: null,
        dontAskAgain: false,
        busy: false,
        error: null
      })
      backfill?.(runId)
      return true
    }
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
        return complete(openRun.id)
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

      const globalRetention = useSettingsStore.getState().transcriptRetentionMode
      const transcriptRetentionMode =
        saveTranscriptTouched || recordAudio
          ? saveTranscript
            ? 'SAVE_LOCAL'
            : globalRetention === 'SESSION_ONLY'
              ? 'SESSION_ONLY'
              : 'OFF'
          : undefined

      const run = await startServiceSession({
        title: pendingTitle.trim(),
        planId: pendingPlanId,
        startSource,
        planSnapshot,
        record: recordAudio,
        ...(transcriptRetentionMode !== undefined ? { transcriptRetentionMode } : {})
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

      return complete(run.id)
    } catch (err) {
      set({
        busy: false,
        error: err instanceof Error ? err.message : 'Could not start service.'
      })
      return false
    }
  }
}))
