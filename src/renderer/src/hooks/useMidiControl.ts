import { useCallback, useEffect, useState } from 'react'
import {
  getMidiControlRuntime,
  type MidiControlStatusSnapshot
} from '../midiControl/midiControlRuntime'

/** Starts the app-lifetime MIDI control runtime (VRS-234). */
export function useMidiControl(): MidiControlStatusSnapshot | null {
  const [status, setStatus] = useState<MidiControlStatusSnapshot | null>(null)

  useEffect(() => {
    const runtime = getMidiControlRuntime()
    const unsub = runtime.subscribe(setStatus)
    void runtime.start()
    return () => {
      unsub()
      // Keep runtime alive for the app session — App unmount is process exit.
    }
  }, [])

  return status
}

export function useMidiControlPanelState(): {
  status: MidiControlStatusSnapshot | null
  refresh: () => Promise<void>
} {
  const [status, setStatus] = useState<MidiControlStatusSnapshot | null>(null)
  const refresh = useCallback(async () => {
    const runtime = getMidiControlRuntime()
    await runtime.refreshStatus()
    setStatus(runtime.getStatus())
  }, [])

  useEffect(() => {
    const runtime = getMidiControlRuntime()
    return runtime.subscribe(setStatus)
  }, [])

  return { status, refresh }
}
