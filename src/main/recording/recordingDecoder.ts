import { spawn } from 'node:child_process'
import fs from 'node:fs'
import { resolveFfmpegPath } from '../../media/ffmpegService'

export const DECODED_SAMPLE_RATE = 16000

export interface DecodedMonoAudio {
  samples: Float32Array
  sampleRate: typeof DECODED_SAMPLE_RATE
}

/**
 * Decode any supported service recording (`.m4a`, `.ogg`, `.opus`, `.mp3`, `.wav`, etc.)
 * to mono 16 kHz Float32 PCM using `ffmpeg-static` streaming stdout pipe (VRS-422).
 * Avoids loading entire raw uncompressed WAV files into a single Node Buffer.
 */
export async function decodeAudioMono16k(
  filePath: string,
  signal?: AbortSignal
): Promise<DecodedMonoAudio | null> {
  if (!fs.existsSync(filePath) || signal?.aborted) return null

  let ffmpegBin: string | null = null
  try {
    ffmpegBin = await resolveFfmpegPath()
  } catch {
    ffmpegBin = null
  }
  if (!ffmpegBin) return null

  return await new Promise<DecodedMonoAudio | null>((resolve) => {
    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      filePath,
      '-vn',
      '-ac',
      '1',
      '-ar',
      String(DECODED_SAMPLE_RATE),
      '-f',
      'f32le',
      'pipe:1'
    ]
    const child = spawn(ffmpegBin, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    const chunks: Buffer[] = []
    let totalBytes = 0
    let settled = false

    const finish = (value: DecodedMonoAudio | null): void => {
      if (settled) return
      settled = true
      if (signal) signal.removeEventListener('abort', onAbort)
      resolve(value)
    }

    const onAbort = (): void => {
      try {
        child.kill('SIGKILL')
      } catch {
        // ignore
      }
      finish(null)
    }

    if (signal) {
      if (signal.aborted) {
        onAbort()
        return
      }
      signal.addEventListener('abort', onAbort, { once: true })
    }

    child.stdout.on('data', (chunk: Buffer) => {
      chunks.push(chunk)
      totalBytes += chunk.length
    })
    child.stderr.on('data', () => {
      // Drain stderr to prevent pipe backpressure.
    })
    child.once('error', () => finish(null))
    child.once('close', (code) => {
      if (code !== 0 || totalBytes < 4) {
        finish(null)
        return
      }
      const usableBytes = totalBytes - (totalBytes % 4)
      const samples = new Float32Array(usableBytes / 4)
      let floatOffset = 0
      let carry: Buffer = Buffer.alloc(0)
      for (const chunk of chunks) {
        const buf = carry.length > 0 ? Buffer.concat([carry, chunk]) : chunk
        const alignedLen = buf.length - (buf.length % 4)
        if (alignedLen > 0) {
          const maxFloats = Math.min(alignedLen / 4, samples.length - floatOffset)
          if (maxFloats > 0) {
            const view = new Float32Array(buf.buffer, buf.byteOffset, maxFloats)
            samples.set(view, floatOffset)
            floatOffset += maxFloats
          }
        }
        carry = alignedLen < buf.length ? buf.subarray(alignedLen) : Buffer.alloc(0)
        if (floatOffset >= samples.length) break
      }
      finish({ samples, sampleRate: DECODED_SAMPLE_RATE })
    })
  })
}
