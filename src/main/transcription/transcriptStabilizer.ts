import type { TranscriptionHypothesis } from '../../shared/transcription'
import {
  emptyStabilizedSnapshot,
  type StabilizationPolicyId,
  type StabilizedTranscriptSnapshot,
  type StabilizerOptions
} from '../../shared/transcriptStabilization'
import { capitalizeEnglish } from './normalizeEnglish'
import { createAlignAttStubPolicy } from './policies/alignAttStub'
import { createLocalAgreement2Policy, type StabilizationPolicy } from './policies/localAgreement2'
import { createStreamingDirectPolicy } from './policies/streamingDirect'
import { SlidingWindowHypothesisNormalizer } from './slidingWindowMerger'

export class TranscriptStabilizer {
  private policy: StabilizationPolicy
  private readonly stripFillers: boolean
  private readonly retrievalDelayMs: number
  private readonly slidingWindowMerger: SlidingWindowHypothesisNormalizer
  private snapshot: StabilizedTranscriptSnapshot

  constructor(options: StabilizerOptions = {}) {
    this.stripFillers = options.stripFillers === true
    this.retrievalDelayMs = options.retrievalDelayMs ?? 0
    this.policy = createPolicy(options.policyId ?? 'local-agreement-2', this.stripFillers)
    this.slidingWindowMerger = new SlidingWindowHypothesisNormalizer()
    this.snapshot = emptyStabilizedSnapshot(this.policy.id)
  }

  getSnapshot(): StabilizedTranscriptSnapshot {
    return this.snapshot
  }

  reset(): StabilizedTranscriptSnapshot {
    this.policy.reset()
    this.slidingWindowMerger.reset()
    this.snapshot = emptyStabilizedSnapshot(this.policy.id)
    return this.snapshot
  }

  setPolicy(policyId: StabilizationPolicyId): StabilizedTranscriptSnapshot {
    if (this.policy.id !== policyId) {
      this.policy = createPolicy(policyId, this.stripFillers)
    }
    return this.reset()
  }

  ingest(hypothesis: TranscriptionHypothesis): StabilizedTranscriptSnapshot | null {
    const normalizedText = this.normalizeHypothesisText(hypothesis)
    const result = this.policy.ingest(normalizedText, hypothesis.kind)
    if (result.skip) return null
    const committedText = capitalizeEnglish(result.committedText)
    const provisionalTail = result.provisionalTail
    const previousCommitted = this.snapshot.display.committedText
    const revision =
      committedText !== previousCommitted ? { previousCommitted, committedText } : null

    this.snapshot = {
      display: { committedText, provisionalTail },
      retrieval: { committedText: this.retrievalCommittedText(committedText) },
      revision,
      policyId: this.policy.id
    }
    return this.snapshot
  }

  private normalizeHypothesisText(hypothesis: TranscriptionHypothesis): string {
    if (hypothesis.hypothesisContract === 'sliding-window-merged') {
      return this.slidingWindowMerger.normalize(hypothesis.text, hypothesis.windowStartMs)
    }
    return hypothesis.text
  }

  private retrievalCommittedText(displayCommitted: string): string {
    void this.retrievalDelayMs
    return displayCommitted
  }
}

function createPolicy(id: StabilizationPolicyId, stripFillers: boolean): StabilizationPolicy {
  if (id === 'streaming-direct') return createStreamingDirectPolicy()
  if (id === 'alignatt') return createAlignAttStubPolicy()
  return createLocalAgreement2Policy({ stripFillers })
}

let singleton: TranscriptStabilizer | null = null

export function getTranscriptStabilizer(): TranscriptStabilizer {
  if (!singleton) singleton = new TranscriptStabilizer()
  return singleton
}

export function setTranscriptStabilizerForTests(next: TranscriptStabilizer | null): void {
  singleton = next
}
