import { buildBoundedQueryWindow } from '../../../src/shared/liveSuggestions/boundedQueryWindow'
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
  revision: StabilizedTranscriptSnapshot['revision'] = null
): StabilizedTranscriptSnapshot {
  const base = emptyStabilizedSnapshot()
  return {
    ...base,
    display: { committedText: committed, provisionalTail: provisional },
    retrieval: { committedText: committed },
    revision
  }
}

describe('buildBoundedQueryWindow', () => {
  it('caps query length by word count from the end of the span', () => {
    const committed = Array.from({ length: 60 }, (_, index) => `word${index}`).join(' ')
    const result = buildBoundedQueryWindow({
      committed,
      provisional: '',
      queryOriginCommittedLength: 0,
      maxQueryWords: 10,
      maxQueryChars: 10_000
    })
    expect(result.queryWordCount).toBe(10)
    expect(result.queryText).toBe(
      Array.from({ length: 10 }, (_, index) => `word${50 + index}`).join(' ')
    )
    expect(result.truncationReason).toBe('max_words')
  })
})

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
      fast.ingest(
        snapshotWithCommitted(`word${i} more text here`, '', {
          previousCommitted: '',
          committedText: `word${i} more text here`
        })
      )
    }
    const fastPause = fast.ingest(
      snapshotWithCommitted('word5 more text here and again', '', {
        previousCommitted: '',
        committedText: 'word5 more text here and again'
      })
    )?.window.estimatedPauseMs

    now = 0
    for (let i = 0; i < 5; i++) {
      now += 900
      slow.ingest(
        snapshotWithCommitted(`slow${i} more text here`, '', {
          previousCommitted: '',
          committedText: `slow${i} more text here`
        })
      )
    }
    const slowPause = slow.ingest(
      snapshotWithCommitted('slow5 more text here and again', '', {
        previousCommitted: '',
        committedText: 'slow5 more text here and again'
      })
    )?.window.estimatedPauseMs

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
      const trigger = assembler.ingest(
        snapshotWithCommitted(`chunk ${i} more words`, '', {
          previousCommitted: '',
          committedText: `chunk ${i} more words`
        })
      )
      if (trigger) triggers.push(trigger.id)
    }
    expect(triggers.length).toBeLessThanOrEqual(2)
  })

  it('does not swallow a short reference arriving within 800 ms throttle window (AI-18)', () => {
    let now = 1000
    const assembler = new UtteranceAssembler({
      clock: { nowMs: () => now },
      config: {
        ...DEFAULT_UTTERANCE_ASSEMBLER_CONFIG,
        throttleMs: 800,
        minMeaningfulChars: 4
      }
    })

    const first = assembler.ingest(
      snapshotWithCommitted('Welcome to service today', '', {
        previousCommitted: '',
        committedText: 'Welcome to service today'
      })
    )
    expect(first).not.toBeNull()

    // 200ms later (< 800ms throttleMs), a short reference arrives
    now += 200
    const second = assembler.ingest(
      snapshotWithCommitted('Welcome to service today John 3:16', '', {
        previousCommitted: 'Welcome to service today',
        committedText: 'Welcome to service today John 3:16'
      })
    )
    expect(second).not.toBeNull()
    expect(second?.queryText).toContain('John 3:16')

    now += 200
    const third = assembler.ingest(
      snapshotWithCommitted('Welcome to service today John 3:16 Romans 828', '', {
        previousCommitted: 'Welcome to service today John 3:16',
        committedText: 'Welcome to service today John 3:16 Romans 828'
      })
    )
    expect(third).not.toBeNull()
    expect(third?.queryText).toContain('Romans 828')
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

  it('bounds query text during hour-long uninterrupted speech', () => {
    let now = 0
    const assembler = new UtteranceAssembler({
      clock: { nowMs: () => now },
      config: {
        throttleMs: 0,
        minMeaningfulChars: 4,
        maxQueryWords: 12,
        maxQueryChars: 120
      }
    })

    let committed = ''
    for (let i = 0; i < 500; i++) {
      now += 100
      committed = committed ? `${committed} token${i}` : `token${i}`
      assembler.ingest(
        snapshotWithCommitted(committed, '', {
          previousCommitted: committed.slice(0, Math.max(0, committed.length - 8)),
          committedText: committed
        })
      )
    }

    const trigger = assembler.ingest(
      snapshotWithCommitted(`${committed} final words added`, 'live tail words', {
        previousCommitted: committed,
        committedText: `${committed} final words added`
      })
    )
    expect(trigger).not.toBeNull()
    expect(trigger!.window.queryWordCount).toBeLessThanOrEqual(12)
    expect(trigger!.window.queryCharCount).toBeLessThanOrEqual(120)
    expect(trigger!.queryText).not.toContain('token0')
  })

  it('keeps only the active streaming utterance when a preceding citation is complete', () => {
    let now = 1000
    const assembler = new UtteranceAssembler({ clock: { nowMs: () => now } })
    const first = 'John chapter three verse sixteen'
    const next = 'Please open the parking lot gate'
    assembler.ingest({
      ...snapshotWithCommitted(first, '', { previousCommitted: '', committedText: first }),
      policyId: 'streaming-direct'
    })
    now += 900
    const committed = first + ' ' + next
    const result = assembler.ingest({
      ...snapshotWithCommitted(committed, '', {
        previousCommitted: first,
        committedText: committed
      }),
      policyId: 'streaming-direct'
    })
    expect(result?.queryText).toBe(next)
    now += 100
    expect(
      assembler.ingest({
        ...snapshotWithCommitted(committed, 'Romans chapter eight verse one'),
        policyId: 'streaming-direct'
      })?.queryText
    ).toBe('Romans chapter eight verse one')
  })

  it('searches a shorter corrected utterance even when the previous query was longer', () => {
    let now = 0
    const assembler = new UtteranceAssembler({ clock: { nowMs: () => now } })
    assembler.ingest(snapshotWithCommitted('a previous long announcement about arriving early'))
    now += 900
    expect(
      assembler.ingest(
        snapshotWithCommitted('God is love', '', {
          previousCommitted: 'a previous long announcement about arriving early',
          committedText: 'God is love'
        })
      )?.queryText
    ).toBe('God is love')
  })

  it('does not leak stale committed text after reset', () => {
    const assembler = new UtteranceAssembler({
      clock: { nowMs: () => 0 },
      config: { throttleMs: 0, minMeaningfulChars: 4, maxQueryWords: 20 }
    })

    assembler.ingest(
      snapshotWithCommitted('old sermon opening about genesis one one', '', {
        previousCommitted: '',
        committedText: 'old sermon opening about genesis one one'
      })
    )
    assembler.reset()
    const trigger = assembler.ingest(
      snapshotWithCommitted('turn in your bibles to john chapter three', '', {
        previousCommitted: '',
        committedText: 'turn in your bibles to john chapter three'
      })
    )
    expect(trigger?.queryText).toBe('turn in your bibles to john chapter three')
    expect(trigger?.queryText).not.toContain('genesis')
  })

  it('records revision reset metadata when committed text is rewritten', () => {
    const assembler = new UtteranceAssembler({
      clock: { nowMs: () => 0 },
      config: { throttleMs: 0, minMeaningfulChars: 4 }
    })

    assembler.ingest(snapshotWithCommitted('first draft of the spoken phrase'))
    const trigger = assembler.ingest(
      snapshotWithCommitted('corrected phrase after stabilization', '', {
        previousCommitted: 'first draft of the spoken phrase',
        committedText: 'corrected phrase after stabilization'
      })
    )
    expect(trigger?.window.truncationReason).toBe('revision_reset')
    expect(trigger?.queryText).toBe('corrected phrase after stabilization')
    expect(trigger?.queryText).not.toContain('first draft')
  })
})

it('a citation in old committed text does not exempt unrelated new speech from the throttle', () => {
  let now = 0
  const assembler = new UtteranceAssembler({ clock: { nowMs: () => now } })
  const first = 'John chapter three verse sixteen'
  const next = first + ' microphone check'
  assembler.ingest({
    ...snapshotWithCommitted(first, '', { previousCommitted: '', committedText: first }),
    policyId: 'streaming-direct'
  })
  now = 100
  expect(
    assembler.ingest({
      ...snapshotWithCommitted(next, '', { previousCommitted: first, committedText: next }),
      policyId: 'streaming-direct'
    })
  ).toBeNull()
})
