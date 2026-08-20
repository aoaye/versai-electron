import fs from 'node:fs'
import path from 'node:path'

/**
 * Streaming WAV writer for interleaved PCM (int16 LE or float32 LE).
 * Header is rewritten on finalize with the final data size.
 */
export type WavSampleFormat = 'pcm_s16le' | 'f32le'

export interface WavWriterOptions {
  filePath: string
  sampleRate: number
  channelCount: number
  sampleFormat?: WavSampleFormat
}

export class WavWriter {
  readonly filePath: string
  readonly sampleRate: number
  readonly channelCount: number
  readonly sampleFormat: WavSampleFormat
  private fd: number | null = null
  private framesWritten = 0
  private finalized = false
  private readonly bytesPerSample: number

  constructor(options: WavWriterOptions) {
    if (options.sampleRate <= 0) throw new Error('sampleRate must be positive')
    if (options.channelCount <= 0) throw new Error('channelCount must be positive')
    this.filePath = options.filePath
    this.sampleRate = options.sampleRate
    this.channelCount = options.channelCount
    this.sampleFormat = options.sampleFormat ?? 'pcm_s16le'
    this.bytesPerSample = this.sampleFormat === 'f32le' ? 4 : 2

    fs.mkdirSync(path.dirname(this.filePath), { recursive: true })
    this.fd = fs.openSync(this.filePath, 'w')
    // Placeholder header; rewritten on finalize.
    fs.writeSync(this.fd, this.buildHeader(0))
  }

  get sampleCount(): number {
    return this.framesWritten
  }

  get isFinalized(): boolean {
    return this.finalized
  }

  /** Append interleaved int16 samples (length must be multiple of channelCount). */
  writeInt16Interleaved(samples: Int16Array): void {
    this.assertOpen()
    if (samples.length === 0) return
    if (samples.length % this.channelCount !== 0) {
      throw new Error(
        `Int16 frame length ${samples.length} is not a multiple of channelCount ${this.channelCount}`
      )
    }
    if (this.sampleFormat !== 'pcm_s16le') {
      throw new Error('writeInt16Interleaved requires pcm_s16le format')
    }
    const bytes = Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength)
    fs.writeSync(this.fd!, bytes)
    this.framesWritten += samples.length / this.channelCount
  }

  /** Append interleaved float32 samples in [-1, 1]; converts to int16 when format is pcm_s16le. */
  writeFloat32Interleaved(samples: Float32Array): void {
    this.assertOpen()
    if (samples.length === 0) return
    if (samples.length % this.channelCount !== 0) {
      throw new Error(
        `Float32 frame length ${samples.length} is not a multiple of channelCount ${this.channelCount}`
      )
    }
    if (this.sampleFormat === 'f32le') {
      const bytes = Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength)
      fs.writeSync(this.fd!, bytes)
      this.framesWritten += samples.length / this.channelCount
      return
    }
    const int16 = new Int16Array(samples.length)
    for (let i = 0; i < samples.length; i++) {
      const clamped = Math.max(-1, Math.min(1, samples[i]!))
      int16[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff)
    }
    this.writeInt16Interleaved(int16)
  }

  finalize(): { sampleCount: number; byteLength: number } {
    if (this.finalized) {
      const stat = fs.statSync(this.filePath)
      return { sampleCount: this.framesWritten, byteLength: stat.size }
    }
    this.assertOpen()
    const dataBytes = this.framesWritten * this.channelCount * this.bytesPerSample
    const header = this.buildHeader(dataBytes)
    fs.writeSync(this.fd!, header, 0, header.length, 0)
    fs.closeSync(this.fd!)
    this.fd = null
    this.finalized = true
    const byteLength = 44 + dataBytes
    return { sampleCount: this.framesWritten, byteLength }
  }

  /** Abandon without rewriting a valid header (caller may delete the file). */
  abort(): void {
    if (this.fd != null) {
      try {
        fs.closeSync(this.fd)
      } catch {
        // ignore
      }
      this.fd = null
    }
    this.finalized = true
  }

  private assertOpen(): void {
    if (this.finalized || this.fd == null) {
      throw new Error('WavWriter is closed')
    }
  }

  private buildHeader(dataBytes: number): Buffer {
    const header = Buffer.alloc(44)
    const audioFormat = this.sampleFormat === 'f32le' ? 3 : 1
    const byteRate = this.sampleRate * this.channelCount * this.bytesPerSample
    const blockAlign = this.channelCount * this.bytesPerSample
    const bitsPerSample = this.bytesPerSample * 8

    header.write('RIFF', 0)
    header.writeUInt32LE(36 + dataBytes, 4)
    header.write('WAVE', 8)
    header.write('fmt ', 12)
    header.writeUInt32LE(16, 16)
    header.writeUInt16LE(audioFormat, 20)
    header.writeUInt16LE(this.channelCount, 22)
    header.writeUInt32LE(this.sampleRate, 24)
    header.writeUInt32LE(byteRate, 28)
    header.writeUInt16LE(blockAlign, 32)
    header.writeUInt16LE(bitsPerSample, 34)
    header.write('data', 36)
    header.writeUInt32LE(dataBytes, 40)
    return header
  }
}
