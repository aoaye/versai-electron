import type { Runtime } from '../schema'

export interface PrefixRollbackProbe {
  status: 'measured' | 'capability-gap' | 'not-applicable'
  gap?: string
}

/**
 * Official Qwen3-ASR "streaming" is vLLM/CUDA accumulated-audio re-decode with
 * prefix rollback. That is not a bounded rolling window. Classify it as re-decode
 * and record the gap rather than treating the label as proof of constant cost.
 */
export function probePrefixRollback(runtime: Runtime): PrefixRollbackProbe {
  if (runtime === 'qwen-pytorch' || runtime === 'qwen-mlx') {
    return {
      status: 'capability-gap',
      gap: 'Official Qwen3-ASR streaming is vLLM/CUDA-only accumulated-audio re-decode with prefix rollback, no live timestamps. This host has no CUDA vLLM path. Measure dictate.sh-style rolling-window / VAD-reset instead; do not treat the streaming label as bounded sustained cost.'
    }
  }
  return {
    status: 'not-applicable',
    gap: 'Prefix-rollback streaming is a Qwen3-ASR official API, not a Whisper/Moonshine policy.'
  }
}
