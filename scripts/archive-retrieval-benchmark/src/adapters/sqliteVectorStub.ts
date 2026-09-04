/**
 * sqlite-vec adapter stub (VRS-268).
 * Reports UNAVAILABLE — no sqlite-vec native dependency in the Electron app.
 */

import type { ArchiveAdapterRunResult, ArchiveRetrievalAdapter } from './types'

export const sqliteVectorStubAdapter: ArchiveRetrievalAdapter = {
  profileId: 'sqlite_vector',
  async run(corpus) {
    const result: ArchiveAdapterRunResult = {
      profileId: 'sqlite_vector',
      status: 'UNAVAILABLE',
      corpusSize: corpus.sizeClass,
      unavailableReason:
        'sqlite-vec (or equivalent SQLite vector extension) is not present in the Electron app; adding it would introduce native packaging risk. BLOCKED pending packaging-safe evidence.'
    }
    return result
  }
}
