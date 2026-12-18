import { ChildProcessWithoutNullStreams, spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import type { NdiOutputSettings } from '../../shared/ndi'

const MAGIC = 0x564e4449 // VNDI

export type SenderStatusLine = {
  phase?: string
  detail?: string
  framesAccepted?: number
  framesDropped?: number
  audioChunksAccepted?: number
}

export type NdiSenderHostHandlers = {
  onStatus: (line: SenderStatusLine) => void
  onExit: (code: number | null) => void
  onError: (message: string) => void
}

/**
 * Child-process boundary for the native NDI sender binary.
 * Skip new frames while a previously accepted packet is draining.
 */
export class NdiSenderHost {
  private child: ChildProcessWithoutNullStreams | null = null
  private readonly handlers: NdiSenderHostHandlers
  private stdinBackpressured = false
  private droppedWrites = 0

  constructor(handlers: NdiSenderHostHandlers) {
    this.handlers = handlers
  }

  get pid(): number | null {
    return this.child?.pid ?? null
  }

  get running(): boolean {
    return !!this.child && !this.child.killed
  }

  get droppedDueToBackpressure(): number {
    return this.droppedWrites
  }

  start(binaryPath: string, libDir: string): boolean {
    this.stop()
    this.droppedWrites = 0
    this.stdinBackpressured = false
    try {
      const child = spawn(binaryPath, [], {
        stdio: ['pipe', 'pipe', 'pipe'],
        env: {
          ...process.env,
          LD_LIBRARY_PATH: [libDir, process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
        }
      })
      this.child = child

      child.on('error', (err) => {
        if (this.child !== child) return
        this.child = null
        this.handlers.onError(err.message)
        this.handlers.onExit(null)
      })
      child.stdin.on('error', (err) => {
        if (this.child === child) this.handlers.onError(err.message)
      })
      child.stdin.on('drain', () => {
        if (this.child !== child) return
        this.stdinBackpressured = false
      })

      const rl = createInterface({ input: child.stdout })
      rl.on('line', (line) => {
        if (this.child !== child) return
        try {
          const parsed = JSON.parse(line) as SenderStatusLine
          this.handlers.onStatus(parsed)
        } catch {
          // ignore non-JSON
        }
      })

      child.stderr.on('data', (buf: Buffer) => {
        if (this.child !== child) return
        const msg = buf.toString('utf8').trim()
        if (msg) this.handlers.onError(msg)
      })

      child.on('exit', (code) => {
        if (this.child !== child) return
        this.child = null
        this.handlers.onExit(code)
      })

      return true
    } catch (err) {
      this.handlers.onError(err instanceof Error ? err.message : String(err))
      return false
    }
  }

  sendStart(settings: NdiOutputSettings): boolean {
    const json = JSON.stringify({
      name: settings.sourceName,
      width: settings.width,
      height: settings.height,
      fps: settings.fps,
      alpha: settings.transparent ? 1 : 0,
      colorRange: settings.colorRange
    })
    return this.writePacket(1, Buffer.from(json, 'utf8'), false)
  }

  sendVideo(bgra: Buffer): boolean {
    return this.writePacket(2, bgra, true)
  }

  sendAudio(interleavedFloat32: Float32Array, channels: number, sampleRate: number): boolean {
    const samples = interleavedFloat32.length / channels
    if (!Number.isInteger(samples) || samples <= 0) return false
    const header = Buffer.alloc(12)
    header.writeUInt32LE(samples, 0)
    header.writeUInt32LE(channels, 4)
    header.writeUInt32LE(sampleRate, 8)
    const floats = Buffer.from(
      interleavedFloat32.buffer,
      interleavedFloat32.byteOffset,
      interleavedFloat32.byteLength
    )
    return this.writePacket(3, Buffer.concat([header, floats]), true)
  }

  sendStop(): boolean {
    return this.writePacket(4, Buffer.alloc(0), false)
  }

  stop(): void {
    const child = this.child
    if (!child) return
    try {
      this.sendStop()
      child.stdin.end()
    } catch {
      // ignore
    }
    try {
      child.kill('SIGTERM')
    } catch {
      // ignore
    }
    this.child = null
  }

  private writePacket(type: number, payload: Buffer, dropOnBackpressure: boolean): boolean {
    const child = this.child
    if (!child || !child.stdin.writable) return false
    if (dropOnBackpressure && this.stdinBackpressured) {
      this.droppedWrites += 1
      return false
    }
    const header = Buffer.alloc(9)
    header.writeUInt32LE(MAGIC, 0)
    header.writeUInt8(type, 4)
    header.writeUInt32LE(payload.length, 5)
    try {
      const okHeader = child.stdin.write(header)
      const okPayload = payload.length === 0 ? true : child.stdin.write(payload)
      if (!okHeader || !okPayload) {
        this.stdinBackpressured = true
        // Writable.write(false) queued this packet. Only subsequent skips are drops.
      }
      return true
    } catch {
      return false
    }
  }
}
