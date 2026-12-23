import { useEffect } from 'react'
import { create } from 'zustand'
import type { SpeakerPackStatus } from '../../../shared/ipc/versaiApi'

interface SpeakerPackState {
  status: SpeakerPackStatus | null
  installing: boolean
  error: string | null
  refresh: () => Promise<void>
  install: () => Promise<void>
}

// Settings opens over Archive. Both surfaces must see the same installation,
// even when the operator closes Settings before the download completes.
let request = 0
export const useSpeakerPackStore = create<SpeakerPackState>((set, get) => ({
  status: null,
  installing: false,
  error: null,
  refresh: async () => {
    const id = ++request
    try {
      const result = await window.api.speakerDiarization.getPackStatus()
      if (!result.success || !result.data) throw new Error()
      if (id === request) set({ status: result.data, error: null })
    } catch {
      if (id === request && !get().installing) {
        set({ status: null, error: 'Could not check the speaker pack.' })
      }
    }
  },
  install: async () => {
    const { status, installing } = get()
    if (installing || !status || status.installed || status.progress !== null) return
    ++request
    set({ installing: true, error: null })
    try {
      const result = await window.api.speakerDiarization.installPack()
      if (!result.success || !result.data?.installed) throw new Error()
      set({ status: result.data, error: null })
    } catch {
      set({ status, error: 'Speaker pack download failed. Check your connection and free space.' })
    } finally {
      ++request
      set({ installing: false })
    }
  }
}))

let observers = 0
let timer: ReturnType<typeof setInterval> | undefined

export function useSpeakerPack(): SpeakerPackState & { downloading: boolean; label: string } {
  const state = useSpeakerPackStore()
  const { refresh, status, installing } = state
  const downloading = installing || status?.progress != null
  useEffect(() => {
    void refresh()
  }, [refresh])
  useEffect(() => {
    if (!downloading) return
    if (++observers === 1) timer = setInterval(() => void refresh(), 1000)
    return () => {
      if (--observers === 0) clearInterval(timer)
    }
  }, [downloading, refresh])
  const label = downloading
    ? `Downloading… ${Math.round((status?.progress ?? 0) * 100)}%`
    : status?.installed
      ? 'Ready'
      : status
        ? 'Not installed'
        : 'Checking…'
  return { ...state, downloading, label }
}
