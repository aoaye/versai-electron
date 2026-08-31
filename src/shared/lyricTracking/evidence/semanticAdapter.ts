/**
 * Optional semantic scoring injected from main / benchmark (VRS-127 EmbeddingEngine).
 * Shared code never imports main engines.
 */
export interface SemanticScoreAdapter {
  /**
   * Return similarity in [0, 1] between transcript text and line matching text,
   * or null when unavailable.
   */
  score(transcriptMatchingText: string, lineMatchingText: string): number | null
}

/** No-op adapter used when semantic evidence is disabled. */
export const disabledSemanticAdapter: SemanticScoreAdapter = {
  score(): null {
    return null
  }
}
