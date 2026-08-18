import { SAMPLE_RATE } from '../schema'

export interface VadGateResult {
  shouldDecode: boolean
  inSpeech: boolean
}

/** Energy VAD: decode-once when a pause follows speech. */
export function vadGate(
  pcm: Float32Array,
  previousInSpeech: boolean,
  rmsThreshold = 0.02
): VadGateResult {
  if (pcm.length === 0) return { shouldDecode: false, inSpeech: previousInSpeech }
  let sum = 0
  for (let i = 0; i < pcm.length; i++) sum += pcm[i] * pcm[i]
  const rms = Math.sqrt(sum / pcm.length)
  const inSpeech = rms >= rmsThreshold
  const shouldDecode = previousInSpeech && !inSpeech
  return { shouldDecode, inSpeech }
}

/**
 * Scan a long chunk in short hops so a 2000 ms window still sees a pause
 * that sits inside the chunk rather than being averaged away.
 */
export function vadGateHops(
  pcm: Float32Array,
  previousInSpeech: boolean,
  hopMs = 100,
  rmsThreshold = 0.02
): VadGateResult {
  const hop = Math.max(1, Math.round((hopMs / 1000) * SAMPLE_RATE))
  let inSpeech = previousInSpeech
  let shouldDecode = false
  for (let i = 0; i < pcm.length; i += hop) {
    const slice = pcm.subarray(i, Math.min(pcm.length, i + hop))
    const step = vadGate(slice, inSpeech, rmsThreshold)
    if (step.shouldDecode) shouldDecode = true
    inSpeech = step.inSpeech
  }
  return { shouldDecode, inSpeech }
}

export function chunkHasSpeech(pcm: Float32Array, rmsThreshold = 0.02): boolean {
  return vadGate(pcm, false, rmsThreshold).inSpeech
}

export function minPauseSamples(pauseMs: number): number {
  return Math.round((pauseMs / 1000) * SAMPLE_RATE)
}
