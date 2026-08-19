import { AUDIO_SAMPLE_RATE } from './audioCapture'

export function downsampleTo16kHz(input: Float32Array, inputRate: number): Float32Array {
  if (input.length === 0) return new Float32Array(0)
  if (!Number.isFinite(inputRate) || inputRate <= 0) return new Float32Array(0)
  if (inputRate === AUDIO_SAMPLE_RATE) {
    return input.slice()
  }

  const ratio = inputRate / AUDIO_SAMPLE_RATE
  const outLength = Math.max(0, Math.floor(input.length / ratio))
  const out = new Float32Array(outLength)
  for (let i = 0; i < outLength; i++) {
    const srcPos = i * ratio
    const i0 = Math.min(input.length - 1, Math.floor(srcPos))
    const i1 = Math.min(input.length - 1, i0 + 1)
    const t = srcPos - i0
    out[i] = input[i0] * (1 - t) + input[i1] * t
  }
  return out
}

export function floatToPcm16(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length)
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i] ?? 0))
    out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff)
  }
  return out
}

export function computeRms(input: Float32Array): number {
  if (input.length === 0) return 0
  let sum = 0
  for (let i = 0; i < input.length; i++) {
    const s = input[i] ?? 0
    sum += s * s
  }
  return Math.sqrt(sum / input.length)
}

export function pcm16ByteLength(samples: Int16Array): number {
  return samples.length * 2
}

export function pcm16ToFloat32(input: Int16Array): Float32Array {
  const out = new Float32Array(input.length)
  for (let i = 0; i < input.length; i++) {
    out[i] = (input[i] ?? 0) / 32768
  }
  return out
}
