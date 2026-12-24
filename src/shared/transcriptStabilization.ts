/** Stabilized transcript types (VRS-138). Display vs retrieval tiers; not verse search. */

export type StabilizationPolicyId = 'streaming-direct' | 'local-agreement-2' | 'alignatt'

export interface DisplayTranscript {
  /** Stable prefix. */
  readonly committedText: string
  /** Unstable suffix; must not repeat committedText. */
  readonly provisionalTail: string
}

export interface RetrievalTranscript {
  /** Optional capture-clock interval between adjacent VAD speech edges at utterance start. */
  readonly precedingSpeechGapMs?: number
  /** Search-ready text. v1 equals display committed (delay 0). */
  readonly committedText: string
}

export interface TranscriptRevision {
  readonly previousCommitted: string
  readonly committedText: string
}

export interface StabilizedTranscriptSnapshot {
  /** An agreed partial can have an empty provisional tail before its final. */
  readonly hasPendingSpeech?: boolean
  readonly display: DisplayTranscript
  readonly retrieval: RetrievalTranscript
  /** Set only on the ingest that changed committed text. */
  readonly revision: TranscriptRevision | null
  readonly policyId: StabilizationPolicyId
}

export interface StabilizerOptions {
  policyId?: StabilizationPolicyId
  stripFillers?: boolean
  /** Reserved two-tier knob; v1 is 0 (retrieval == display committed). */
  retrievalDelayMs?: number
}

export function emptyStabilizedSnapshot(
  policyId: StabilizationPolicyId = 'local-agreement-2'
): StabilizedTranscriptSnapshot {
  return {
    display: { committedText: '', provisionalTail: '' },
    retrieval: { committedText: '' },
    revision: null,
    policyId
  }
}
