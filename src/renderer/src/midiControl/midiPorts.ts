/**
 * Shared MIDI port helpers (VRS-234). Prefer EventTarget midimessage listeners —
 * never assign `onmidimessage`, so MTC (VRS-175) can keep its handler.
 */

import type { MidiPortSnapshot } from '../../../shared/midiControl'

export interface WebMIDIPortLike {
  id: string
  name?: string
  manufacturer?: string
  type?: string
  state?: string
  send?: (data: number[] | Uint8Array) => void
  addEventListener: (type: string, listener: (event: Event) => void) => void
  removeEventListener?: (type: string, listener: (event: Event) => void) => void
}

export type WebMidiPortCollection =
  | Map<string, WebMIDIPortLike>
  | {
      values: () => IterableIterator<WebMIDIPortLike>
      get: (id: string) => WebMIDIPortLike | undefined
    }

export interface WebMIDIAccessLike {
  inputs: WebMidiPortCollection
  outputs: WebMidiPortCollection
  onstatechange: (() => void) | null
  addEventListener?: (type: string, listener: () => void) => void
  removeEventListener?: (type: string, listener: () => void) => void
}

export function portValues(collection: WebMidiPortCollection): IterableIterator<WebMIDIPortLike> {
  return collection.values()
}

export async function requestMidiAccess(): Promise<WebMIDIAccessLike | null> {
  const nav = globalThis as unknown as {
    navigator?: { requestMIDIAccess?: (opts?: { sysex?: boolean }) => Promise<WebMIDIAccessLike> }
  }
  if (!nav.navigator?.requestMIDIAccess) return null
  try {
    return await nav.navigator.requestMIDIAccess({ sysex: true })
  } catch {
    return null
  }
}

export function listMidiPortSnapshots(access: WebMIDIAccessLike): MidiPortSnapshot[] {
  const ports: MidiPortSnapshot[] = []
  for (const input of portValues(access.inputs)) {
    ports.push({
      portId: input.id,
      name: input.name ?? null,
      manufacturer: input.manufacturer ?? null,
      role: 'input'
    })
  }
  for (const output of portValues(access.outputs)) {
    ports.push({
      portId: output.id,
      name: output.name ?? null,
      manufacturer: output.manufacturer ?? null,
      role: 'output'
    })
  }
  return ports
}
