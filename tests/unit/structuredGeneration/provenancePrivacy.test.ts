import { StructuredGenerationProvenanceStore } from '../../../src/main/structuredGeneration/provenanceStore'
import type { StructuredGenerationProvenance } from '../../../src/shared/structuredGeneration/types'

describe('structuredGeneration provenance privacy (VRS-215)', () => {
  it('stores hashes and metadata without raw lyric text', () => {
    const store = new StructuredGenerationProvenanceStore()
    const sensitiveLyrics = 'Amazing grace how sweet the sound\nThat saved a wretch like me\n'
    const provenance: StructuredGenerationProvenance = {
      taskId: 'lyric-formatting',
      sourceHash: 'sha256-deadbeef',
      modelId: 'deterministic-parser',
      modelRevision: 'deterministic-parser',
      quantization: 'none',
      runtime: 'deterministic',
      runtimeVersion: '1.0.0',
      taskVersion: '1.0.0',
      schemaVersion: 1,
      schemaValid: true,
      taskValid: true,
      latencyMs: 12
    }

    store.record('run-1', provenance, true)
    const serialized = JSON.stringify(store.list())
    expect(serialized).toContain('sha256-deadbeef')
    expect(serialized).not.toContain(sensitiveLyrics)
    expect(serialized).not.toContain('Amazing grace')
  })
})
