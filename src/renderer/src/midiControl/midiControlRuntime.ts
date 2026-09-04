/**
 * App-lifetime MIDI control runtime (VRS-234).
 * Demuxes non-MTC messages to main ingest; never assigns `onmidimessage`.
 */

import type {
  MidiControlProfile,
  MidiDeviceBinding,
  MidiLearnCapture,
  MidiPortSnapshot
} from '../../../shared/midiControl'
import { isMtcOrTimeCodeMessage } from '../../../shared/midiControl'
import {
  listMidiPortSnapshots,
  portValues,
  requestMidiAccess,
  type WebMIDIAccessLike,
  type WebMIDIPortLike
} from './midiPorts'

type MidiMessageEventLike = Event & { data?: Uint8Array }

export type MidiControlStatusSnapshot = {
  profile: MidiControlProfile
  learnActive: boolean
  pendingCapture: MidiLearnCapture | null
  adminAllowed: boolean
  settingsEnabled: boolean
  midiAvailable: boolean
  ports: MidiPortSnapshot[]
}

type StatusListener = (status: MidiControlStatusSnapshot | null) => void

function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `midi-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

function emptyStatus(): MidiControlStatusSnapshot {
  return {
    profile: { version: 1, enabled: false, devices: [], mappings: [] },
    learnActive: false,
    pendingCapture: null,
    adminAllowed: false,
    settingsEnabled: false,
    midiAvailable: false,
    ports: []
  }
}

/**
 * Resolve a stable profile binding for an input port.
 * Only lastPortId matches — never name-only auto-attach.
 */
export function resolveBindingForPort(
  devices: readonly MidiDeviceBinding[],
  portId: string
): MidiDeviceBinding | null {
  return devices.find((d) => d.role === 'input' && d.lastPortId === portId) ?? null
}

export class MidiControlRuntime {
  private access: WebMIDIAccessLike | null = null
  private started = false
  private disposed = false
  private syncing = false
  private syncQueued = false
  private readonly attached = new Map<string, (event: Event) => void>()
  private learnBindingId: string | null = null
  private status: MidiControlStatusSnapshot = emptyStatus()
  private readonly statusListeners = new Set<StatusListener>()
  private stateChangeHandler: (() => void) | null = null

  subscribe(listener: StatusListener): () => void {
    this.statusListeners.add(listener)
    listener(this.status)
    return () => {
      this.statusListeners.delete(listener)
    }
  }

  getStatus(): MidiControlStatusSnapshot {
    return this.status
  }

  async start(): Promise<void> {
    if (this.started || this.disposed) return
    this.started = true
    this.access = await requestMidiAccess()
    this.status = {
      ...this.status,
      midiAvailable: this.access != null,
      ports: this.access ? listMidiPortSnapshots(this.access) : []
    }
    this.emitStatus()
    if (!this.access) return

    this.stateChangeHandler = () => {
      void this.syncAndAttach()
    }
    if (typeof this.access.addEventListener === 'function') {
      this.access.addEventListener('statechange', this.stateChangeHandler)
    } else {
      this.access.onstatechange = this.stateChangeHandler
    }
    await this.syncAndAttach()
    await this.refreshStatus()
  }

  stop(): void {
    this.disposed = true
    if (this.access) {
      if (this.stateChangeHandler && typeof this.access.removeEventListener === 'function') {
        this.access.removeEventListener('statechange', this.stateChangeHandler)
      } else {
        this.access.onstatechange = null
      }
      for (const [portId, handler] of this.attached) {
        const port = this.access.inputs.get(portId)
        port?.removeEventListener?.('midimessage', handler)
      }
    }
    this.stateChangeHandler = null
    this.attached.clear()
    this.access = null
    this.started = false
  }

  private emitStatus(): void {
    for (const listener of this.statusListeners) listener(this.status)
  }

  async refreshStatus(): Promise<void> {
    const res = await window.api.midiControl.getStatus()
    if (!res.success || !res.data) return
    const data = res.data as Omit<MidiControlStatusSnapshot, 'midiAvailable' | 'ports'>
    this.status = {
      ...data,
      midiAvailable: this.access != null,
      ports: this.access ? listMidiPortSnapshots(this.access) : []
    }
    if (this.status.learnActive && !this.learnBindingId) {
      this.learnBindingId = newId()
    }
    if (!this.status.learnActive) this.learnBindingId = null
    this.emitStatus()
  }

  private async syncAndAttach(): Promise<void> {
    if (!this.access) return
    if (this.syncing) {
      this.syncQueued = true
      return
    }
    this.syncing = true
    try {
      do {
        this.syncQueued = false
        const ports = listMidiPortSnapshots(this.access)
        await window.api.midiControl.syncPorts(ports)
        await this.refreshStatus()

        for (const input of portValues(this.access.inputs)) {
          if (this.attached.has(input.id)) continue
          const handler = (event: Event): void => {
            void this.handleMessage(input, event as MidiMessageEventLike)
          }
          input.addEventListener('midimessage', handler)
          this.attached.set(input.id, handler)
        }
        for (const portId of [...this.attached.keys()]) {
          if (!this.access.inputs.get(portId)) {
            this.attached.delete(portId)
          }
        }
      } while (this.syncQueued)
    } finally {
      this.syncing = false
    }
  }

  private async handleMessage(port: WebMIDIPortLike, event: MidiMessageEventLike): Promise<void> {
    const data = event.data
    if (!data || data.length === 0) return
    const bytes = Array.from(data)
    if (isMtcOrTimeCodeMessage(bytes)) return

    const profile = this.status.profile
    const bound = resolveBindingForPort(profile.devices, port.id)
    let bindingId: string
    if (this.status.learnActive) {
      bindingId = bound?.bindingId ?? this.learnBindingId ?? newId()
      this.learnBindingId = bindingId
    } else if (bound) {
      bindingId = bound.bindingId
    } else {
      return
    }

    const res = await window.api.midiControl.ingest({
      bindingId,
      portId: port.id,
      nameHint: port.name ?? null,
      manufacturerHint: port.manufacturer ?? null,
      bytes
    })
    if (!res.success || !res.data) return
    const payload = res.data as {
      learnCapture?: MidiLearnCapture | null
      feedbackOut?: Array<{ bindingId: string; bytes: number[]; outputPortId: string | null }>
    }
    if (payload.learnCapture) await this.refreshStatus()
    for (const out of payload.feedbackOut ?? []) {
      this.sendFeedback(out.outputPortId, out.bytes)
    }
  }

  private sendFeedback(outputPortId: string | null, bytes: number[]): void {
    if (!this.access || !outputPortId) return
    const output = this.access.outputs.get(outputPortId)
    output?.send?.(bytes)
  }
}

let singleton: MidiControlRuntime | null = null

export function getMidiControlRuntime(): MidiControlRuntime {
  if (!singleton) singleton = new MidiControlRuntime()
  return singleton
}

export function resetMidiControlRuntimeForTests(): void {
  singleton?.stop()
  singleton = null
}
