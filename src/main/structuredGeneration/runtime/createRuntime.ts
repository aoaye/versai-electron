import type { StructuredGenerationModelManifest } from '../modelManifest'
import {
  DeterministicStructuredGenerationRuntime,
  UnavailableStructuredGenerationRuntime
} from './deterministicRuntime'
import { LlamaCppStructuredGenerationRuntime } from './llamaCppRuntime'
import type { StructuredGenerationRuntimeAdapter } from './types'

export interface CreateStructuredGenerationRuntimeOptions {
  modelPath?: string
}

export function createStructuredGenerationRuntime(
  manifest: StructuredGenerationModelManifest,
  options?: CreateStructuredGenerationRuntimeOptions
): StructuredGenerationRuntimeAdapter {
  if (manifest.runtime === 'deterministic') {
    return new DeterministicStructuredGenerationRuntime()
  }
  if (manifest.runtime === 'llama-cpp-gguf') {
    return new LlamaCppStructuredGenerationRuntime({
      modelId: manifest.id,
      modelPath: options?.modelPath ?? ''
    })
  }
  return new UnavailableStructuredGenerationRuntime(`${manifest.runtime}:${manifest.id}`)
}
