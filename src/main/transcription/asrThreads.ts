import { cpus } from 'node:os'
import type { SystemPerformanceMode } from '../../shared/transcription'

export type AsrThreadBackendId =
  | 'zipformer-en'
  | 'nemotron-en'
  | 'nemotron-multi'
  | 'parakeet-tdt-en'
  | 'parakeet-second-pass'
  | 'qwen-mixed'
  | 'whisper-second-pass'

/**
 * Backend-aware intra-op thread sizing for ONNX/Sherpa ASR engines (VRS-348).
 *
 * Honors the 2026-12-13 i7-8565U (4C/8T) benchmark where Nemotron streaming was fastest
 * at 2 threads (RTF 0.457 vs 0.595 at 4 threads and 0.736 at 6 threads).
 */
export function resolveAsrNumThreads(
  mode: SystemPerformanceMode | undefined,
  backendId: AsrThreadBackendId,
  cpuCount = cpus().length
): number {
  const cores = Math.max(1, Math.floor(cpuCount))
  const effectiveMode: SystemPerformanceMode = mode ?? 'standard'

  switch (backendId) {
    case 'nemotron-en':
    case 'nemotron-multi':
      if (cores <= 8 || effectiveMode === 'basic') return 2
      return Math.min(4, Math.max(2, Math.floor(cores / 4)))

    case 'zipformer-en':
      if (effectiveMode === 'basic' || cores <= 4) return 2
      return Math.min(4, Math.max(2, Math.floor(cores / 3)))

    case 'parakeet-tdt-en':
      if (cores <= 4) return 2
      return Math.min(4, Math.max(2, Math.floor(cores / 2)))

    case 'parakeet-second-pass':
      if (cores <= 4) return 1
      if (cores <= 8) return 2
      return Math.min(4, Math.max(2, Math.floor(cores / 4)))

    case 'qwen-mixed':
      if (effectiveMode === 'basic') return 2
      if (cores >= 12) return Math.min(6, Math.floor(cores / 2))
      return Math.min(4, Math.max(2, Math.floor(cores / 2)))

    case 'whisper-second-pass':
      if (effectiveMode === 'basic') return Math.min(2, Math.max(1, Math.floor(cores / 2)))
      return Math.min(4, Math.max(2, Math.floor(cores / 2)))
  }
}
