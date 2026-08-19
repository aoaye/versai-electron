import { V1_MANUAL_RETRIEVAL_PROFILE } from './retrievalProfile'

export type RetrievalSensitivity = 'low' | 'normal' | 'high'

export interface SensitivitySearchOverrides {
  limit: number
  semanticK: number
}

/** Operator-facing presets — never expose raw cosine. */
export function sensitivityOverrides(
  sensitivity: RetrievalSensitivity
): SensitivitySearchOverrides {
  switch (sensitivity) {
    case 'low':
      return { limit: 8, semanticK: 8 }
    case 'high':
      return { limit: 40, semanticK: 30 }
    case 'normal':
    default:
      return {
        limit: V1_MANUAL_RETRIEVAL_PROFILE.limit,
        semanticK: V1_MANUAL_RETRIEVAL_PROFILE.semanticK
      }
  }
}
