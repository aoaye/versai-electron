import type { StabilizedTranscriptSnapshot } from '../transcriptStabilization'
import type { SearchTrigger, SearchTriggerReason } from './types'

export interface UtteranceAssemblerConfig {
  /** Minimum ms between emitted triggers. */
  throttleMs: number
  /** Force a trigger if no pause within this interval during continuous speech. */
  maxIntervalMs: number
  /** Minimum new committed characters to count as meaningful. */
  minMeaningfulChars: number
  /** EMA smoothing factor for inter-word gap estimates (0–1). */
  pauseEmaAlpha: number
  /** Multiplier on EMA pause estimate to detect end-of-phrase. */
  pauseThresholdMultiplier: number
  /** Floor pause estimate in ms. */
  minPauseEstimateMs: number
}

export const DEFAULT_UTTERANCE_ASSEMBLER_CONFIG: UtteranceAssemblerConfig = {
  throttleMs: 800,
  maxIntervalMs: 12_000,
  minMeaningfulChars: 8,
  pauseEmaAlpha: 0.25,
  pauseThresholdMultiplier: 1.35,
  minPauseEstimateMs: 280
}

export interface UtteranceAssemblerClock {
  nowMs(): number
}

export interface UtteranceAssemblerDeps {
  config?: Partial<UtteranceAssemblerConfig>
  clock?: UtteranceAssemblerClock
  createId?: () => string
}

function defaultClock(): UtteranceAssemblerClock {
  return { nowMs: () => Date.now() }
}

function countWords(text: string): number {
  const trimmed = text.trim()
  if (!trimmed) return 0
  return trimmed.split(/\s+/).filter(Boolean).length
}

/**
 * Adaptive utterance assembly for live retrieval (VRS-142).
 * Emits throttled SearchTrigger payloads from stabilized transcript tiers.
 */
export class UtteranceAssembler {
  private readonly config: UtteranceAssemblerConfig
  private readonly clock: UtteranceAssemblerClock
  private readonly createId: () => string

  private lastCommitted = ''
  private lastProvisional = ''
  private lastIngestMs = 0
  private lastTriggerMs = 0
  private lastSpeechActivityMs = 0
  private estimatedPauseMs: number
  private triggerCounter = 0

  constructor(deps: UtteranceAssemblerDeps = {}) {
    this.config = { ...DEFAULT_UTTERANCE_ASSEMBLER_CONFIG, ...deps.config }
    this.clock = deps.clock ?? defaultClock()
    this.createId = deps.createId ?? (() => `trigger-${++this.triggerCounter}`)
    this.estimatedPauseMs = this.config.minPauseEstimateMs
    const now = this.clock.nowMs()
    this.lastIngestMs = now
    this.lastSpeechActivityMs = now
    this.lastTriggerMs = now - this.config.throttleMs
  }

  reset(): void {
    this.lastCommitted = ''
    this.lastProvisional = ''
    const now = this.clock.nowMs()
    this.lastIngestMs = now
    this.lastSpeechActivityMs = now
    this.lastTriggerMs = now - this.config.throttleMs
    this.estimatedPauseMs = this.config.minPauseEstimateMs
  }

  ingest(snapshot: StabilizedTranscriptSnapshot): SearchTrigger | null {
    const now = this.clock.nowMs()
    const committed = snapshot.retrieval.committedText.trim()
    const provisional = snapshot.display.provisionalTail.trim()
    const queryText = [committed, provisional].filter(Boolean).join(' ').trim()
    if (!queryText) {
      this.lastIngestMs = now
      return null
    }

    const gapMs = Math.max(0, now - this.lastIngestMs)
    this.lastIngestMs = now

    const committedDelta = committed.length - this.lastCommitted.length
    const hadRevision = snapshot.revision != null
    const wordDelta = countWords(committed) - countWords(this.lastCommitted)

    if (wordDelta > 0 && gapMs > 0) {
      const perWordGap = gapMs / wordDelta
      this.estimatedPauseMs = Math.max(
        this.config.minPauseEstimateMs,
        this.estimatedPauseMs * (1 - this.config.pauseEmaAlpha) +
          perWordGap * this.config.pauseEmaAlpha
      )
    }

    if (committed !== this.lastCommitted || provisional !== this.lastProvisional) {
      this.lastSpeechActivityMs = now
    }

    this.lastCommitted = committed
    this.lastProvisional = provisional

    const pauseThreshold = this.estimatedPauseMs * this.config.pauseThresholdMultiplier
    const sinceSpeech = now - this.lastSpeechActivityMs
    const sinceTrigger = now - this.lastTriggerMs

    let reason: SearchTriggerReason | null = null
    if (hadRevision && committedDelta >= this.config.minMeaningfulChars) {
      reason = 'segment_finality'
    } else if (committedDelta >= this.config.minMeaningfulChars) {
      reason = 'meaningful_tokens'
    } else if (sinceSpeech >= pauseThreshold && sinceTrigger >= this.config.throttleMs) {
      reason = 'pause'
    } else if (sinceTrigger >= this.config.maxIntervalMs) {
      reason = 'max_interval'
    }

    if (!reason || sinceTrigger < this.config.throttleMs) {
      return null
    }

    this.lastTriggerMs = now
    return {
      id: this.createId(),
      queryText,
      atMs: now,
      reason,
      window: {
        committedLength: committed.length,
        provisionalLength: provisional.length,
        estimatedPauseMs: Math.round(this.estimatedPauseMs)
      }
    }
  }
}
