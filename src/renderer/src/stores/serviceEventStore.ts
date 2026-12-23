import { create } from 'zustand'
import type {
  ListServiceEventsOptions,
  ServiceEvent,
  ServiceEventInput,
  ServiceRun,
  StartServiceRunInput
} from '../../../shared/serviceEvents'

export interface ServiceEventState {
  openRun: ServiceRun | null
  /** Visible when a fallback FIRST_LIVE / RECORDING / TRANSCRIPTION run was created. */
  fallbackNotice: string | null
  /** Elapsed ms for ACTIVE run; updated by tickElapsed. */
  elapsedMs: number
  lastError: string | null
  /** Current plan hints for explicit/fallback start titles (set by App). */
  planTitleHint: string | null
  planIdHint: string | null
  /** Last ENDED/INTERRUPTED run id retained for Service Review entry (VRS-226). */
  lastEndedRunId: string | null
  hydrateOpenRun: () => Promise<ServiceRun | null>
  startRun: (
    input: StartServiceRunInput,
    options?: { suppressFallbackNotice?: boolean }
  ) => Promise<ServiceRun | null>
  endRun: (runId?: string) => Promise<ServiceRun | null>
  discardRun: (runId?: string) => Promise<boolean>
  appendBatch: (events: ServiceEventInput[], runId?: string) => Promise<boolean>
  list: (runId: string, options?: ListServiceEventsOptions) => Promise<ServiceEvent[]>
  clearFallbackNotice: () => void
  setFallbackNotice: (notice: string | null) => void
  setPlanHints: (title: string | null, planId: string | null) => void
  tickElapsed: () => void
  setLastError: (message: string | null) => void
}

function reviveRun(run: ServiceRun | null): ServiceRun | null {
  if (!run) return null
  return {
    ...run,
    startedAt: new Date(run.startedAt),
    endedAt: run.endedAt ? new Date(run.endedAt) : null,
    createdAt: new Date(run.createdAt)
  }
}

function serviceEventsApi():
  | {
      getOpenRun: () => Promise<{
        success: boolean
        data?: ServiceRun | null
        error?: { message: string }
      }>
      startRun: (
        input: StartServiceRunInput
      ) => Promise<{ success: boolean; data?: ServiceRun; error?: { message: string } }>
      endRun: (
        runId: string
      ) => Promise<{ success: boolean; data?: ServiceRun; error?: { message: string } }>
      discardRun: (runId: string) => Promise<{ success: boolean; error?: { message: string } }>
      appendBatch: (
        runId: string,
        events: ServiceEventInput[]
      ) => Promise<{ success: boolean; error?: { message: string } }>
      list: (
        runId: string,
        options?: ListServiceEventsOptions
      ) => Promise<{ success: boolean; data?: ServiceEvent[]; error?: { message: string } }>
    }
  | undefined {
  if (typeof window === 'undefined') return undefined
  return window.api?.serviceEvents
}

export const useServiceEventStore = create<ServiceEventState>((set, get) => ({
  openRun: null,
  fallbackNotice: null,
  elapsedMs: 0,
  lastError: null,
  planTitleHint: null,
  planIdHint: null,
  lastEndedRunId: null,

  setLastError: (lastError) => set({ lastError }),

  clearFallbackNotice: () => set({ fallbackNotice: null }),
  setFallbackNotice: (fallbackNotice) => set({ fallbackNotice }),
  setPlanHints: (planTitleHint, planIdHint) => set({ planTitleHint, planIdHint }),

  tickElapsed: () => {
    const run = get().openRun
    if (!run || run.status !== 'ACTIVE') {
      set({ elapsedMs: 0 })
      return
    }
    set({ elapsedMs: Math.max(0, Date.now() - new Date(run.startedAt).getTime()) })
  },

  hydrateOpenRun: async () => {
    const api = serviceEventsApi()
    if (!api) {
      set({ openRun: null })
      return null
    }
    const res = await api.getOpenRun()
    if (!res.success) {
      set({ lastError: res.error?.message ?? 'Failed to load service run', openRun: null })
      return null
    }
    const openRun = reviveRun(res.data ?? null)
    set({
      openRun,
      lastError: null,
      elapsedMs:
        openRun?.status === 'ACTIVE'
          ? Math.max(0, Date.now() - new Date(openRun.startedAt).getTime())
          : 0
    })
    return openRun
  },

  startRun: async (input, options) => {
    const api = serviceEventsApi()
    if (!api) {
      set({ lastError: 'Service events API unavailable' })
      return null
    }
    const res = await api.startRun(input)
    if (!res.success || !res.data) {
      const message = res.error?.message ?? 'Failed to start service'
      set({ lastError: message })
      return null
    }
    const openRun = reviveRun(res.data)!
    set({
      openRun,
      lastError: null,
      elapsedMs: 0,
      fallbackNotice:
        input.startSource === 'EXPLICIT' || options?.suppressFallbackNotice
          ? get().fallbackNotice
          : `Service started automatically (${input.startSource.replace('_', ' ').toLowerCase()}).`
    })
    return openRun
  },

  endRun: async (runId) => {
    const id = runId ?? get().openRun?.id
    if (!id) return null
    const api = serviceEventsApi()
    if (!api) {
      set({ lastError: 'Service events API unavailable' })
      return null
    }
    const res = await api.endRun(id)
    if (!res.success || !res.data) {
      set({ lastError: res.error?.message ?? 'Failed to end service' })
      return null
    }
    const ended = reviveRun(res.data)!
    set({
      openRun: null,
      elapsedMs: 0,
      fallbackNotice: null,
      lastError: null,
      lastEndedRunId: ended.id
    })
    return ended
  },

  discardRun: async (runId) => {
    const id = runId ?? get().openRun?.id
    if (!id) return false
    const api = serviceEventsApi()
    if (!api) {
      set({ lastError: 'Service events API unavailable' })
      return false
    }
    const res = await api.discardRun(id)
    if (!res.success) {
      set({ lastError: res.error?.message ?? 'Failed to discard service run' })
      return false
    }
    set({
      openRun: null,
      elapsedMs: 0,
      fallbackNotice: null,
      lastError: null,
      ...(get().lastEndedRunId === id ? { lastEndedRunId: null } : {})
    })
    return true
  },

  /** Await only from background instrumentation, never on the render / live path. */
  appendBatch: async (events, runId) => {
    const run = get().openRun
    if (!run || run.status !== 'ACTIVE' || (runId && runId !== run.id) || !events.length)
      return false
    const api = serviceEventsApi()
    try {
      const result = await api?.appendBatch(run.id, events)
      if (result?.success) return true
      if (get().openRun?.id === run.id)
        set({ lastError: result?.error?.message ?? 'Failed to append service events' })
    } catch {
      if (get().openRun?.id === run.id) set({ lastError: 'Failed to append service events' })
    }
    return false
  },

  list: async (runId, options) => {
    const api = serviceEventsApi()
    if (!api) {
      set({ lastError: 'Service events API unavailable' })
      return []
    }
    const res = await api.list(runId, options)
    if (!res.success || !res.data) {
      set({ lastError: res.error?.message ?? 'Failed to list service events' })
      return []
    }
    return res.data
  }
}))
