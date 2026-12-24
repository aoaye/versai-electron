import { useSyncExternalStore } from 'react'
import {
  emptyLyricTrackingSessionSnapshot,
  type LyricTrackingSessionSnapshot
} from '../../../shared/lyricTracking/coordinator'

// All operator surfaces share a single IPC stream. Retire its snapshot when
// the last surface closes, including during StrictMode's setup/cleanup cycle.
const idle = emptyLyricTrackingSessionSnapshot(0)
let snapshot = idle
const listeners = new Set<() => void>()
let disconnect: (() => void) | undefined

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  const api = window.api?.lyricTracking
  if (!disconnect && api?.onSnapshot) {
    let current = true
    let received = false
    const update = (next: LyricTrackingSessionSnapshot): void => {
      if (!current) return
      received = true
      snapshot = next
      listeners.forEach((notify) => notify())
    }
    const off = api.onSnapshot(update)
    disconnect = () => {
      current = false
      off()
      snapshot = idle
    }
    void api
      .getSnapshot?.()
      .then((result) => {
        if (!received && result.success && result.data) update(result.data)
      })
      .catch(() => {
        /* The stream remains available after an initial read failure. */
      })
  }
  return () => {
    listeners.delete(listener)
    if (!listeners.size) {
      disconnect?.()
      disconnect = undefined
    }
  }
}

const read = (): LyricTrackingSessionSnapshot => snapshot
const inactive = (): (() => void) => () => undefined
const readIdle = (): LyricTrackingSessionSnapshot => idle
export function useLyricTrackingSession(enabled = true): LyricTrackingSessionSnapshot {
  return useSyncExternalStore(enabled ? subscribe : inactive, enabled ? read : readIdle)
}
