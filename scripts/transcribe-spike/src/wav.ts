import { writeFileSync } from 'node:fs'
import { SAMPLE_RATE } from './schema'

export function encodeWavPcm16(samples: Float32Array, sampleRate = SAMPLE_RATE): Buffer {
  const dataSize = samples.length * 2
  const buffer = Buffer.alloc(44 + dataSize)
  buffer.write('RIFF', 0)
  buffer.writeUInt32LE(36 + dataSize, 4)
  buffer.write('WAVE', 8)
  buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(sampleRate, 24)
  buffer.writeUInt32LE(sampleRate * 2, 28)
  buffer.writeUInt16LE(2, 32)
  buffer.writeUInt16LE(16, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(dataSize, 40)
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    buffer.writeInt16LE(Math.round(s * 32767), 44 + i * 2)
  }
  return buffer
}

export function decodeWavPcm16(wav: Buffer): { samples: Float32Array; sampleRate: number } {
  if (wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Not a WAV file')
  }
  let offset = 12
  let sampleRate = SAMPLE_RATE
  let dataOffset = -1
  let dataSize = 0
  while (offset + 8 <= wav.length) {
    const id = wav.toString('ascii', offset, offset + 4)
    const size = wav.readUInt32LE(offset + 4)
    if (id === 'fmt ') {
      sampleRate = wav.readUInt32LE(offset + 12)
    } else if (id === 'data') {
      dataOffset = offset + 8
      dataSize = size
      break
    }
    offset += 8 + size + (size % 2)
  }
  if (dataOffset < 0) throw new Error('WAV missing data chunk')
  const count = Math.floor(dataSize / 2)
  const samples = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    samples[i] = wav.readInt16LE(dataOffset + i * 2) / 32767
  }
  return { samples, sampleRate }
}

/** Speech-shaped bursts of tone separated by silence — for VAD and queue tests, not WER. */
export function synthesizeSermonShapedPcm(durationMs: number): Float32Array {
  const n = Math.round((durationMs / 1000) * SAMPLE_RATE)
  const out = new Float32Array(n)
  const cycle = SAMPLE_RATE * 2
  for (let i = 0; i < n; i++) {
    const pos = i % cycle
    const speaking = pos < SAMPLE_RATE * 1.4
    if (speaking) {
      out[i] = 0.18 * Math.sin((2 * Math.PI * 180 * i) / SAMPLE_RATE)
    }
  }
  return out
}

export function writeWavFile(path: string, samples: Float32Array, sampleRate = SAMPLE_RATE): void {
  writeFileSync(path, encodeWavPcm16(samples, sampleRate))
}
