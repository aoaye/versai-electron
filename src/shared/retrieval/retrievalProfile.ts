import type { RetrievalCandidate, RetrievalFusionDebug } from './fusion'
import type { SemanticPartialState } from './semanticReadiness'
import { emptySemanticPartial } from './semanticReadiness'
import { DEFAULT_CHUNK_PROFILE, DESIGNATED_PIVOT_ID, type ChunkType } from './types'

export const V1_RETRIEVAL_PROFILE_VERSION = 'v1.0.0'

export type RetrievalSurface = 'manual' | 'live'

export interface RetrievalProfile {
  version: string
  surface: RetrievalSurface
  chunkTypes: readonly ChunkType[]
  rrfK: number
  limit: number
  semanticK: number
  lexicalLimit: number
  spanWindow: number
  maxSpanVerses: number
  semanticTimeoutMs: number
  defaultTranslationIds: readonly string[]
  /** Cap on Automatic / Selected corpus size (VRS-133). */
  maxSearchTranslations: number
  /** Max lexical translation RRF contributions per verse (VRS-133). */
  agreementCap: number
}

const SHARED = {
  version: V1_RETRIEVAL_PROFILE_VERSION,
  chunkTypes: DEFAULT_CHUNK_PROFILE,
  rrfK: 60,
  semanticK: 20,
  lexicalLimit: 50,
  spanWindow: 2,
  maxSpanVerses: 8,
  defaultTranslationIds: [DESIGNATED_PIVOT_ID],
  maxSearchTranslations: 3,
  agreementCap: 3
} as const

export const V1_MANUAL_RETRIEVAL_PROFILE: RetrievalProfile = {
  ...SHARED,
  surface: 'manual',
  limit: 20,
  semanticTimeoutMs: 2000
}

export const V1_LIVE_RETRIEVAL_PROFILE: RetrievalProfile = {
  ...SHARED,
  surface: 'live',
  limit: 8,
  semanticTimeoutMs: 1000
}

export function profileForSurface(surface: RetrievalSurface = 'manual'): RetrievalProfile {
  return surface === 'live' ? V1_LIVE_RETRIEVAL_PROFILE : V1_MANUAL_RETRIEVAL_PROFILE
}

export interface RetrievalSearchResult {
  query: string
  profileVersion: string
  surface: RetrievalSurface
  /** Live references whose first verse was inferred from a bare chapter. */
  chapterFallbackIds?: string[]
  candidates: RetrievalCandidate[]
  partial: SemanticPartialState
  fusionDebug?: RetrievalFusionDebug
}

export { emptySemanticPartial }
export type { SemanticPartialState, SemanticOutcome, SemanticReadiness } from './semanticReadiness'
