import { spawn, type ChildProcessByStdio } from 'node:child_process'
import type { Readable, Writable } from 'node:stream'
import fs from 'node:fs'
import { resolveFfmpegPath } from '../../media/ffmpegService'

export interface FfmpegAudioEncoderOptions {
  filePath: string
  sampleRate: number
  channelCount: number
  bitrateKbps?: number
}

export interface FinalizedAudioResult {
  sampleCount: number
  byteLength: number
}

/**
 * Streaming fragmented AAC `.m4a` encoder backed by `ffmpeg-static` (VRS-422).
 * Uses `-movflags +frag_keyframe+empty_moov+default_base_moof` so audio remains
 * playable even if the process terminates unexpectedly before finalize().
 */
export class FfmpegAudioEncoder {
  readonly filePath: string
  readonly sampleRate: number
  readonly channelCount: number
  readonly bitrateKbps: number
  readonly sampleFormat = 'aac' as const
  readonly container = 'm4a' as const
  readonly codec = 'aac' as const

  private child: ChildProcessByStdio<Writable, null, Readable> | null = null
  private _sampleCount = 0
  private _closed = false
  private _failedError: Error | null = null
  private exitPromise: Promise<number | null>

  constructor(options: FfmpegAudioEncoderOptions, ffmpegBin?: string) {
    if (options.sampleRate <= 0) throw new Error('sampleRate must be positive')
    if (options.channelCount <= 0) throw new Error('channelCount must be positive')

    this.filePath = options.filePath
    this.sampleRate = options.sampleRate
    this.channelCount = options.channelCount
    this.bitrateKbps = options.bitrateKbps ?? (options.channelCount === 1 ? 64 : 96)

    const bin = ffmpegBin ?? 'ffmpeg'
    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      's16le',
      '-ar',
      String(this.sampleRate),
      '-ac',
      String(this.channelCount),
      '-i',
      'pipe:0',
      '-c:a',
      'aac',
      '-b:a',
      `${this.bitrateKbps}k`,
      '-movflags',
      '+frag_keyframe+empty_moov+default_base_moof',
      '-f',
      'mp4',
      this.filePath
    ]

    this.child = spawn(bin, args, { stdio: ['pipe', 'ignore', 'pipe'] })
    let stderr = ''
    this.child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < 4096) stderr += chunk.toString('utf8')
    })
    this.child.stdin.on('error', (err) => {
      if (!this._closed) {
        this._failedError = err instanceof Error ? err : new Error(String(err))
      }
    })
    this.exitPromise = new Promise<number | null>((resolve) => {
      if (!this.child) {
        resolve(null)
        return
      }
      this.child.once('error', (err) => {
        this._failedError = err instanceof Error ? err : new Error(String(err))
        resolve(null)
      })
      this.child.once('close', (code) => {
        if (code !== 0 && !this._failedError && !this._closed) {
          this._failedError = new Error(
            `ffmpeg exited with code ${code}${stderr.trim() ? `: ${stderr.trim()}` : ''}`
          )
        }
        resolve(code)
      })
    })
  }

  get sampleCount(): number {
    return this._sampleCount
  }

  get failedError(): Error | null {
    return this._failedError
  }

  writeFloat32Interleaved(samples: Float32Array): void {
    if (this._closed || !this.child || this._failedError) return
    if (samples.length === 0) return
    const pcm = new Int16Array(samples.length)
    for (let i = 0; i < samples.length; i += 1) {
      const s = Math.max(-1, Math.min(1, samples[i] ?? 0))
      pcm[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff)
    }
    this.writeInt16Interleaved(pcm)
  }

  writeInt16Interleaved(samples: Int16Array): void {
    if (this._closed || !this.child || this._failedError) return
    if (samples.length === 0) return
    if (samples.length % this.channelCount !== 0) {
      throw new Error(
        `Sample buffer length (${samples.length}) is not divisible by channelCount (${this.channelCount})`
      )
    }
    const bytes = Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength)
    // Copy slice so caller/worklet can reuse backing buffer safely.
    const owned = Buffer.from(bytes)
    this.child.stdin.write(owned)
    this._sampleCount += samples.length / this.channelCount
  }

  async finalize(timeoutMs = 10000): Promise<FinalizedAudioResult> {
    if (this._closed) {
      return { sampleCount: this._sampleCount, byteLength: this.readFileSize() }
    }
    this._closed = true
    const child = this.child
    if (child && !child.stdin.destroyed) {
      try {
        child.stdin.end()
      } catch {
        // ignore broken pipe on finalize
      }
    }

    let timer: ReturnType<typeof setTimeout> | null = null
    await Promise.race([
      this.exitPromise,
      new Promise<void>((resolve) => {
        timer = setTimeout(() => {
          try {
            child?.kill('SIGKILL')
          } catch {
            // ignore
          }
          resolve()
        }, timeoutMs)
      })
    ])
    if (timer) clearTimeout(timer)
    this.child = null
    if (this._failedError) {
      console.warn('[recording] ffmpeg encoder finished with error:', this._failedError.message)
    }
    return { sampleCount: this._sampleCount, byteLength: this.readFileSize() }
  }

  abort(): void {
    if (this._closed) return
    this._closed = true
    const child = this.child
    const targetPath = this.filePath
    const removePartial = (): void => {
      try {
        if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath)
      } catch {
        // ignore Windows lock / already deleted
      }
    }
    try {
      child?.once('close', removePartial)
      child?.stdin.destroy()
      child?.kill('SIGKILL')
    } catch {
      // ignore
    }
    this.child = null
    removePartial()
  }

  private readFileSize(): number {
    try {
      return fs.statSync(this.filePath).size
    } catch {
      return 0
    }
  }
}

export async function createFfmpegAudioEncoder(
  options: FfmpegAudioEncoderOptions
): Promise<FfmpegAudioEncoder | null> {
  try {
    const ffmpegBin = await resolveFfmpegPath()
    if (!ffmpegBin) return null
    return new FfmpegAudioEncoder(options, ffmpegBin)
  } catch {
    return null
  }
}
