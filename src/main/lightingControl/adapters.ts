/**
 * Lighting output adapters (VRS-235). UDP I/O stays in main.
 */

import dgram from 'node:dgram'
import { randomFillSync } from 'node:crypto'
import {
  ARTNET_DEFAULT_PORT,
  buildArtNetDmxPacket,
  buildSacnDataPacket,
  SACN_DEFAULT_PORT,
  sacnMulticastAddress,
  type LightingEndpoint
} from '../../shared/lightingControl'

export interface LightingSendResult {
  ok: boolean
  code?: string
  message?: string
}

export interface LightingOutputAdapter {
  readonly protocol: LightingEndpoint['protocol']
  start(): Promise<void>
  stop(): Promise<void>
  send(endpoint: LightingEndpoint, dmx: Uint8Array, sequence: number): Promise<LightingSendResult>
}

export class UnsupportedDmxAdapter implements LightingOutputAdapter {
  readonly protocol = 'dmx' as const
  async start(): Promise<void> {
    /* no-op */
  }
  async stop(): Promise<void> {
    /* no-op */
  }
  async send(): Promise<LightingSendResult> {
    return {
      ok: false,
      code: 'dmx_unsupported',
      message: 'Direct DMX is not production-validated; use Art-Net or sACN'
    }
  }
}

export class ArtNetUdpAdapter implements LightingOutputAdapter {
  readonly protocol = 'artnet' as const
  private socket: dgram.Socket | null = null

  async start(): Promise<void> {
    if (this.socket) return
    this.socket = dgram.createSocket({ type: 'udp4', reuseAddr: true })
    await new Promise<void>((resolve, reject) => {
      this.socket!.once('error', reject)
      this.socket!.bind(0, () => resolve())
    })
  }

  async stop(): Promise<void> {
    if (!this.socket) return
    await new Promise<void>((resolve) => this.socket!.close(() => resolve()))
    this.socket = null
  }

  async send(
    endpoint: LightingEndpoint,
    dmx: Uint8Array,
    sequence: number
  ): Promise<LightingSendResult> {
    try {
      if (!this.socket) await this.start()
      const packet = buildArtNetDmxPacket({
        universe: endpoint.universe,
        sequence,
        physical: 0,
        dmx
      })
      const host = endpoint.host ?? '255.255.255.255'
      const port = endpoint.port ?? ARTNET_DEFAULT_PORT
      await new Promise<void>((resolve, reject) => {
        this.socket!.send(packet, port, host, (err) => (err ? reject(err) : resolve()))
      })
      return { ok: true }
    } catch (err) {
      return {
        ok: false,
        code: 'artnet_send_failed',
        message: err instanceof Error ? err.message : String(err)
      }
    }
  }
}

export class SacnUdpAdapter implements LightingOutputAdapter {
  readonly protocol = 'sacn' as const
  private socket: dgram.Socket | null = null
  private readonly cid = (() => {
    const buf = new Uint8Array(16)
    randomFillSync(buf)
    return buf
  })()

  async start(): Promise<void> {
    if (this.socket) return
    this.socket = dgram.createSocket({ type: 'udp4', reuseAddr: true })
    await new Promise<void>((resolve, reject) => {
      this.socket!.once('error', reject)
      this.socket!.bind(0, () => resolve())
    })
  }

  async stop(): Promise<void> {
    if (!this.socket) return
    await new Promise<void>((resolve) => this.socket!.close(() => resolve()))
    this.socket = null
  }

  async send(
    endpoint: LightingEndpoint,
    dmx: Uint8Array,
    sequence: number
  ): Promise<LightingSendResult> {
    try {
      if (!this.socket) await this.start()
      const packet = buildSacnDataPacket({
        universe: endpoint.universe,
        sequence,
        priority: endpoint.priority,
        cid: this.cid,
        sourceName: 'VersAI',
        dmx
      })
      const host = endpoint.host ?? sacnMulticastAddress(endpoint.universe)
      const port = endpoint.port ?? SACN_DEFAULT_PORT
      await new Promise<void>((resolve, reject) => {
        this.socket!.send(packet, port, host, (err) => (err ? reject(err) : resolve()))
      })
      return { ok: true }
    } catch (err) {
      return {
        ok: false,
        code: 'sacn_send_failed',
        message: err instanceof Error ? err.message : String(err)
      }
    }
  }
}

export function createDefaultAdapters(): Record<
  LightingEndpoint['protocol'],
  LightingOutputAdapter
> {
  return {
    artnet: new ArtNetUdpAdapter(),
    sacn: new SacnUdpAdapter(),
    dmx: new UnsupportedDmxAdapter()
  }
}

/** In-memory fake for tests — records frames, can throw on demand. */
export class FakeLightingAdapter implements LightingOutputAdapter {
  readonly protocol: LightingEndpoint['protocol']
  readonly frames: Array<{ endpointId: string; dmx: Uint8Array }> = []
  failNext = false
  crashed = false

  constructor(protocol: LightingEndpoint['protocol'] = 'artnet') {
    this.protocol = protocol
  }

  async start(): Promise<void> {
    /* no-op */
  }
  async stop(): Promise<void> {
    /* no-op */
  }

  async send(endpoint: LightingEndpoint, dmx: Uint8Array): Promise<LightingSendResult> {
    if (this.crashed) {
      throw new Error('adapter crashed')
    }
    if (this.failNext) {
      this.failNext = false
      return { ok: false, code: 'fake_fail', message: 'Injected failure' }
    }
    this.frames.push({ endpointId: endpoint.endpointId, dmx: new Uint8Array(dmx) })
    return { ok: true }
  }
}
