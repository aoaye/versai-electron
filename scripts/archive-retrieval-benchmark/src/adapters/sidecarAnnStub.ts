/**
 * Sidecar ANN adapter stub (VRS-268).
 * Reports UNAVAILABLE / DEFER — no ANN native dependency selected.
 */

import type { ArchiveAdapterRunResult, ArchiveRetrievalAdapter } from './types'

export const sidecarAnnStubAdapter: ArchiveRetrievalAdapter = {
  profileId: 'sidecar_ann',
  async run(corpus) {
    const result: ArchiveAdapterRunResult = {
      profileId: 'sidecar_ann',
      status: 'UNAVAILABLE',
      corpusSize: corpus.sizeClass,
      unavailableReason:
        'No bounded sidecar ANN dependency selected. Exact bounded matrix PASSes for small/medium; ANN packaging soak and large-archive evidence remain DEFER.',
      acceleratorMetadata: {
        generation: 0,
        checksum: 'none',
        modelId: corpus.modelId,
        dimension: corpus.dimension,
        quantization: 'int8',
        builtAt: new Date(0).toISOString()
      }
    }
    return result
  }
}
