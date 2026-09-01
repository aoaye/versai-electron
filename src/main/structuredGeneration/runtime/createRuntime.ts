import type { StructuredGenerationModelManifest } from '../modelManifest'
import {
  DeterministicStructuredGenerationRuntime,
  UnavailableStructuredGenerationRuntime
} from './deterministicRuntime'
import type { StructuredGenerationRuntimeAdapter } from './types'

export function createStructuredGenerationRuntime(
  manifest: StructuredGenerationModelManifest
): StructuredGenerationRuntimeAdapter {
  if (manifest.runtime === 'deterministic') {
    return new DeterministicStructuredGenerationRuntime()
  }
  return new UnavailableStructuredGenerationRuntime(`${manifest.runtime}:${manifest.id}`)
}
