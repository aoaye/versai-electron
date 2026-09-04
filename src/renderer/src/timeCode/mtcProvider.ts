import {
  MtcAssembler,
  observationFromMtcComponents,
  type TimecodeProviderError
} from '../../../shared/timeCode'
import type { TimeCodeIngestController } from './timeCodeIngestController'

/**
 * Web MIDI-based MTC provider. Listens for `F1` quarter-frame and
 * `F0 7F cc 01 01 …` full-frame SysEx messages on the configured port and
 * forwards decoded observations to the shared controller.
 *
 * Web MIDI availability is optional: `navigator.requestMIDIAccess` is missing
 * in some environments (older Safari, MSE-only Electron builds). This provider
 * handles that gracefully by reporting DISCONNECTED once and staying inert.
 */

interface WebMIDIAccessLike {
  inputs: Map<string, WebMIDIInputLike>
  onstatechange: ((event: WebMIDIConnectionEvent) => void) | null
  addEventListener?: (type: string, listener: (event: WebMIDIConnectionEvent) => void) => void
  removeEventListener?: (type: string, listener: (event: WebMIDIConnectionEvent) => void) => void
}

interface WebMIDIConnectionEvent {
  port: { id?: string; type?: string; state?: string }
}

interface WebMIDIMessageEvent {
  data: Uint8Array
  timeStamp?: number
}

interface WebMIDIInputLike {
  id: string
  name?: string
  onmidimessage: ((event: WebMIDIMessageEvent) => void) | null
}

export interface MtcProviderOptions {
  controller: TimeCodeIngestController
  midiPortId: string
}

export interface MtcPortInfo {
  id: string
  name: string
}

export class MtcProvider {
  private controller: TimeCodeIngestController
  private access: WebMIDIAccessLike | null = null
  private input: WebMIDIInputLike | null = null
  private assembler: MtcAssembler | null = null
  private portId: string
  private previousFrame: number | null = null
  private stateChangeHandler: ((event: WebMIDIConnectionEvent) => void) | null = null

  constructor(options: MtcProviderOptions) {
    this.controller = options.controller
    this.portId = options.midiPortId
  }

  async enable(portId: string = this.portId): Promise<void> {
    this.portId = portId
    if (!portId) {
      await this.controller.markDisconnected()
      return
    }
    if (!this.access) {
      const access = await requestMidiAccess()
      if (!access) {
        await this.controller.markDisconnected()
        return
      }
      this.access = access
      this.stateChangeHandler = (event) => {
        this.handleStateChange(event)
      }
      // Prefer EventTarget listeners so MIDI control can share the same access.
      if (typeof this.access.addEventListener === 'function') {
        this.access.addEventListener('statechange', this.stateChangeHandler)
      } else {
        this.access.onstatechange = this.stateChangeHandler
      }
    }
    this.attachInput(portId)
  }

  disable(): void {
    this.detachInput()
    if (this.access) {
      if (this.stateChangeHandler && typeof this.access.removeEventListener === 'function') {
        this.access.removeEventListener('statechange', this.stateChangeHandler)
      } else {
        this.access.onstatechange = null
      }
      this.stateChangeHandler = null
      this.access = null
    }
    void this.controller.disable()
  }

  updatePort(portId: string): void {
    if (portId === this.portId) return
    this.portId = portId
    this.detachInput()
    if (this.access && portId) {
      this.attachInput(portId)
    } else {
      void this.controller.markDisconnected()
    }
  }

  /** List currently discovered input ports (empty when Web MIDI is missing). */
  async listPorts(): Promise<MtcPortInfo[]> {
    if (!this.access) {
      const access = await requestMidiAccess()
      if (!access) return []
      this.access = access
    }
    const results: MtcPortInfo[] = []
    for (const [, input] of this.access.inputs) {
      results.push({ id: input.id, name: input.name ?? input.id })
    }
    return results
  }

  private attachInput(portId: string): void {
    if (!this.access) return
    const input = this.access.inputs.get(portId) ?? null
    if (!input) {
      void this.controller.markDisconnected()
      return
    }
    this.input = input
    this.assembler = new MtcAssembler(portId)
    this.previousFrame = null
    input.onmidimessage = (event) => this.handleMessage(event)
  }

  private detachInput(): void {
    if (this.input) {
      try {
        this.input.onmidimessage = null
      } catch {
        // Some MIDI implementations throw on write to closed port; ignore.
      }
      this.input = null
    }
    this.assembler = null
    this.previousFrame = null
  }

  private handleStateChange(event: WebMIDIConnectionEvent): void {
    const port = event.port
    if (!port?.id || port.type !== 'input') return
    if (port.id === this.portId) {
      if (port.state === 'connected' && !this.input) {
        this.attachInput(port.id)
      } else if (port.state === 'disconnected') {
        this.detachInput()
        void this.controller.markDisconnected()
      }
    }
  }

  private handleMessage(event: WebMIDIMessageEvent): void {
    const data = event.data
    if (!data || data.length === 0 || !this.assembler) return
    const arrivedAtWallMs =
      typeof event.timeStamp === 'number' && Number.isFinite(event.timeStamp)
        ? nowWallMsFromMidiTimestamp(event.timeStamp)
        : Date.now()
    const status = data[0]
    if (status === 0xf1 && data.length === 2) {
      const payload = data[1]
      const piece = (payload >> 4) & 0b111
      const nibble = payload & 0b1111
      const result = this.assembler.onQuarterFrame(piece, nibble, arrivedAtWallMs)
      this.consumeResult(result, arrivedAtWallMs)
      return
    }
    if (
      status === 0xf0 &&
      data.length >= 10 &&
      data[1] === 0x7f &&
      data[3] === 0x01 &&
      data[4] === 0x01
    ) {
      const hr = data[5]
      const mn = data[6]
      const sc = data[7]
      const fr = data[8]
      const result = this.assembler.onFullFrame(hr, mn, sc, fr, arrivedAtWallMs)
      this.consumeResult(result, arrivedAtWallMs)
    }
  }

  private consumeResult(
    result: ReturnType<MtcAssembler['onQuarterFrame']>,
    arrivedAtWallMs: number
  ): void {
    if (result.error) {
      void this.controller.recordError(result.error as TimecodeProviderError)
      return
    }
    if (!result.components) return
    const observation = observationFromMtcComponents({
      sourceId: this.portId,
      arrivedAtWallMs,
      components: result.components,
      previousFrame: this.previousFrame
    })
    this.previousFrame = observation.absoluteFrame
    void this.controller.ingest(observation)
  }
}

async function requestMidiAccess(): Promise<WebMIDIAccessLike | null> {
  try {
    const nav = globalThis as unknown as {
      navigator?: { requestMIDIAccess?: (opts?: { sysex?: boolean }) => Promise<WebMIDIAccessLike> }
    }
    if (!nav.navigator?.requestMIDIAccess) return null
    const access = await nav.navigator.requestMIDIAccess({ sysex: true })
    return access
  } catch {
    return null
  }
}

function nowWallMsFromMidiTimestamp(_timeStamp: number): number {
  // Web MIDI timestamps are DOMHighResTimeStamps in the same clock as
  // `performance.now()`. We convert to absolute wall ms by adding
  // `performance.timeOrigin`.
  if (typeof performance !== 'undefined' && typeof performance.timeOrigin === 'number') {
    return performance.timeOrigin + _timeStamp
  }
  return Date.now()
}
