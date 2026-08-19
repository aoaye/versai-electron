import type { TranscriptionEngine } from '../../shared/transcription'

export type TranscriptionBackendFactory = () => TranscriptionEngine

const backends = new Map<string, TranscriptionBackendFactory>()

export function registerTranscriptionBackend(
  id: string,
  factory: TranscriptionBackendFactory
): void {
  backends.set(id, factory)
}

export function createTranscriptionBackend(id: string): TranscriptionEngine {
  const factory = backends.get(id)
  if (!factory) {
    throw new Error(`Unknown transcription backend: ${id}`)
  }
  return factory()
}

export function listTranscriptionBackends(): string[] {
  return [...backends.keys()]
}

export function hasTranscriptionBackend(id: string): boolean {
  return backends.has(id)
}

export function resetTranscriptionBackends(): void {
  backends.clear()
}
