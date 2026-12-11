import type { TranscriptionHypothesis } from '../../shared/transcription'
import {
  emptyStabilizedSnapshot,
  type StabilizationPolicyId,
  type StabilizedTranscriptSnapshot,
  type StabilizerOptions
} from '../../shared/transcriptStabilization'
import { validateDisplayPolishDiff } from '../../shared/transcription/transcriptPolishDiffGuard'
import { capitalizeEnglish } from './normalizeEnglish'
import { createAlignAttStubPolicy } from './policies/alignAttStub'
import { createLocalAgreement2Policy, type StabilizationPolicy } from './policies/localAgreement2'
import { createStreamingDirectPolicy } from './policies/streamingDirect'
import { SlidingWindowHypothesisNormalizer } from './slidingWindowMerger'

const MAX_POLISHED_SEGMENTS = 32

export class TranscriptStabilizer {
  private policy: StabilizationPolicy
  private readonly stripFillers: boolean
  private readonly retrievalDelayMs: number
  private readonly slidingWindowMerger: SlidingWindowHypothesisNormalizer
  private snapshot: StabilizedTranscriptSnapshot
  private rawCommitted = ''
  private readonly polishedSegments: Array<{ offset: number; raw: string; polished: string }> = []
  private revisionSpans = new WeakMap<
    NonNullable<StabilizedTranscriptSnapshot['revision']>,
    number
  >()
  private activeUtterance: { id: string; revision: number } | null = null
  private readonly finalizedUtterances = new Set<string>()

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
    this.rawCommitted = ''
    this.polishedSegments.length = 0
    this.revisionSpans = new WeakMap()
    this.activeUtterance = null
    this.finalizedUtterances.clear()
    this.snapshot = emptyStabilizedSnapshot(this.policy.id)
    return this.snapshot
  }

  setPolicy(policyId: StabilizationPolicyId): StabilizedTranscriptSnapshot {
    if (this.policy.id !== policyId) {
      this.policy = createPolicy(policyId, this.stripFillers)
    }
    return this.reset()
  }

  ingest(
    hypothesis: TranscriptionHypothesis,
    precedingSpeechGapMs?: number
  ): StabilizedTranscriptSnapshot | null {
    if (hypothesis.utteranceId && hypothesis.revision !== undefined) {
      if (this.finalizedUtterances.has(hypothesis.utteranceId)) return null
      if (
        this.activeUtterance?.id === hypothesis.utteranceId &&
        this.activeUtterance.revision >= hypothesis.revision
      ) {
        return null
      }
      this.activeUtterance = { id: hypothesis.utteranceId, revision: hypothesis.revision }
      if (hypothesis.kind === 'final') this.finalizedUtterances.add(hypothesis.utteranceId)
    }
    const normalizedText = this.normalizeHypothesisText(hypothesis)
    const result = this.policy.ingest(normalizedText, hypothesis.kind)
    if (result.skip) return null
    const rawCommitted = capitalizeEnglish(result.committedText)
    const provisionalTail = result.provisionalTail
    const previousCommitted = this.rawCommitted
    const revision =
      rawCommitted !== previousCommitted ? { previousCommitted, committedText: rawCommitted } : null
    if (revision && rawCommitted.startsWith(previousCommitted)) {
      const suffix = rawCommitted.slice(previousCommitted.length)
      this.revisionSpans.set(
        revision,
        previousCommitted.length + suffix.length - suffix.trimStart().length
      )
    }
    this.rawCommitted = rawCommitted

    const displayCommitted = this.buildPolishedDisplay(rawCommitted)

    this.snapshot = {
      display: { committedText: displayCommitted, provisionalTail },
      retrieval: {
        committedText: this.retrievalCommittedText(rawCommitted),
        ...(precedingSpeechGapMs !== undefined ? { precedingSpeechGapMs } : {})
      },
      revision,
      policyId: this.policy.id
    }
    return this.snapshot
  }

  /**
   * Apply verified display-only polish to a committed segment without altering
   * `retrieval.committedText` or emitting a retrieval/archive revision (AI-14).
   */
  applyDisplayPolish(
    rawSegment: string,
    polishedSegment: string,
    revision?: NonNullable<StabilizedTranscriptSnapshot['revision']>
  ): StabilizedTranscriptSnapshot | null {
    const rawTrimmed = rawSegment.trim()
    const polishedTrimmed = polishedSegment.trim()
    if (!rawTrimmed || !polishedTrimmed || rawTrimmed === polishedTrimmed) return null
    const offset = revision
      ? this.revisionSpans.get(revision)
      : this.rawCommitted.indexOf(rawTrimmed)
    if (offset === undefined || offset < 0 || !this.rawCommitted.startsWith(rawTrimmed, offset)) {
      return null
    }
    if (!validateDisplayPolishDiff(rawTrimmed, polishedTrimmed).ok) return null

    const existingIdx = this.polishedSegments.findIndex((s) => s.offset === offset)
    if (existingIdx >= 0) {
      this.polishedSegments[existingIdx] = { offset, raw: rawTrimmed, polished: polishedTrimmed }
    } else {
      if (this.polishedSegments.length >= MAX_POLISHED_SEGMENTS) {
        this.polishedSegments.shift()
      }
      this.polishedSegments.push({ offset, raw: rawTrimmed, polished: polishedTrimmed })
    }

    const displayCommitted = this.buildPolishedDisplay(this.rawCommitted)
    if (displayCommitted === this.snapshot.display.committedText) return null

    this.snapshot = {
      ...this.snapshot,
      display: {
        ...this.snapshot.display,
        committedText: displayCommitted
      },
      revision: null
    }
    return this.snapshot
  }

  private buildPolishedDisplay(rawCommitted: string): string {
    if (!rawCommitted || this.polishedSegments.length === 0) return rawCommitted
    let out = rawCommitted
    const segments = [...this.polishedSegments].sort((a, b) => b.offset - a.offset)
    for (const seg of segments) {
      if (rawCommitted.startsWith(seg.raw, seg.offset)) {
        out = out.slice(0, seg.offset) + seg.polished + out.slice(seg.offset + seg.raw.length)
      }
    }
    return out
  }

  private normalizeHypothesisText(hypothesis: TranscriptionHypothesis): string {
    if (hypothesis.hypothesisContract === 'sliding-window-merged') {
      return this.slidingWindowMerger.normalize(hypothesis.text, hypothesis.windowStartMs)
    }
    return hypothesis.text
  }

  private retrievalCommittedText(rawCommitted: string): string {
    void this.retrievalDelayMs
    return rawCommitted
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
