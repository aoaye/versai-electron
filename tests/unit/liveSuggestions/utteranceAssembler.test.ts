import {
  DEFAULT_UTTERANCE_ASSEMBLER_CONFIG,
  UtteranceAssembler
} from '../../../src/shared/liveSuggestions/utteranceAssembler'
import {
  emptyStabilizedSnapshot,
  type StabilizedTranscriptSnapshot
} from '../../../src/shared/transcriptStabilization'

function snapshotWithCommitted(
  committed: string,
  provisional = '',
  revision = false
): StabilizedTranscriptSnapshot {
  const base = emptyStabilizedSnapshot()
  return {
    ...base,
    display: { committedText: committed, provisionalTail: provisional },
    retrieval: { committedText: committed },
    revision: revision ? { previousCommitted: '', committedText: committed } : null
  }
}

describe('UtteranceAssembler', () => {
  it('adapts pause estimate for fast vs slow speakers', () => {
    let now = 0
    const fast = new UtteranceAssembler({
      clock: { nowMs: () => now },
      config: { throttleMs: 0, minMeaningfulChars: 4, minPauseEstimateMs: 50 }
    })
    const slow = new UtteranceAssembler({
      clock: { nowMs: () => now },
      config: { throttleMs: 0, minMeaningfulChars: 4, minPauseEstimateMs: 50 }
    })

    for (let i = 0; i < 5; i++) {
      now += 120
      fast.ingest(snapshotWithCommitted(`word${i} more text here`, '', true))
    }
    const fastPause = fast.ingest(snapshotWithCommitted('word5 more text here and again', '', true))
      ?.window.estimatedPauseMs

    now = 0
    for (let i = 0; i < 5; i++) {
      now += 900
      slow.ingest(snapshotWithCommitted(`slow${i} more text here`, '', true))
    }
    const slowPause = slow.ingest(snapshotWithCommitted('slow5 more text here and again', '', true))
      ?.window.estimatedPauseMs

    expect(fastPause).toBeDefined()
    expect(slowPause).toBeDefined()
    expect(fastPause!).toBeLessThan(slowPause!)
  })

  it('throttles triggers during continuous speech', () => {
    let now = 0
    const assembler = new UtteranceAssembler({
      clock: { nowMs: () => now },
      config: {
        ...DEFAULT_UTTERANCE_ASSEMBLER_CONFIG,
        throttleMs: 1000,
        minMeaningfulChars: 4
      }
    })

    const triggers: string[] = []
    for (let i = 0; i < 8; i++) {
      now += 200
      const trigger = assembler.ingest(snapshotWithCommitted(`chunk ${i} more words`, '', true))
      if (trigger) triggers.push(trigger.id)
    }
    expect(triggers.length).toBeLessThanOrEqual(2)
  })

  it('fires max-interval trigger during extended speech without pauses', () => {
    let now = 0
    const assembler = new UtteranceAssembler({
      clock: { nowMs: () => now },
      config: {
        throttleMs: 500,
        maxIntervalMs: 2000,
        minMeaningfulChars: 40
      }
    })

    assembler.ingest(
      snapshotWithCommitted('initial long enough committed phrase for first trigger')
    )
    now += 2100
    const trigger = assembler.ingest(
      snapshotWithCommitted(
        'initial long enough committed phrase for first trigger',
        'still speaking'
      )
    )
    expect(trigger?.reason).toBe('max_interval')
  })
})
