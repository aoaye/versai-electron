import { buildBoundedQueryWindow } from '../../../src/shared/liveSuggestions/boundedQueryWindow'
import {
  DEFAULT_UTTERANCE_ASSEMBLER_CONFIG,
  UtteranceAssembler
} from '../../../src/shared/liveSuggestions/utteranceAssembler'
import { parseEmbeddedSpokenReferences } from '../../../src/shared/referenceParser'
import type { BookResolver } from '../../../src/shared/scriptureReference'

const resolveTestBook: BookResolver = (raw) => {
  const key = raw.trim().toLowerCase()
  if (key === 'john') return { bookNumber: 43, bookName: 'John', bookId: 'JHN' }
  if (key === 'romans') return { bookNumber: 45, bookName: 'Romans', bookId: 'ROM' }
  return null
}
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

  it('preserves early and late scripture references across long streaming-direct finals (VRS-356)', () => {
    const now = 1000
    const assembler = new UtteranceAssembler({ clock: { nowMs: () => now } })
    const filler = Array.from({ length: 60 }, (_, i) => `message${i}`).join(' ')
    const longFinal = `Turn to John 3:16 right now. ${filler}. Also look at Romans 8:28 today.`
    const trigger = assembler.ingest({
      ...snapshotWithCommitted(longFinal, '', { previousCommitted: '', committedText: longFinal }),
      policyId: 'streaming-direct'
    })
    expect(trigger).not.toBeNull()
    expect(trigger!.subQueries?.some((q) => q.includes('John 3:16'))).toBe(true)
    expect(trigger!.subQueries?.some((q) => q.includes('Romans 8:28'))).toBe(true)
  })

  it.each([
    ['John chapter 3 verse 16 then Romans 8', 'Romans 8'],
    ['First Thessalonians five', 'First Thessalonians five'],
    ['First Peter 3', 'First Peter 3'],
    ['First John 3', 'First John 3'],
    ['Psalm twenty three', 'Psalm twenty three'],
    ['a very long sentence '.repeat(60) + 'Romans 8', 'Romans 8']
  ])('binds a verse continuation to the last bounded chapter in %s', (first, expected) => {
    let now = 1000
    const assembler = new UtteranceAssembler({ clock: { nowMs: () => now } })
    assembler.ingest({
      ...snapshotWithCommitted(first, '', { previousCommitted: '', committedText: first }),
      policyId: 'streaming-direct'
    })
    now += 1200
    const trigger = assembler.ingest({
      ...snapshotWithCommitted(first, 'verse 5'),
      policyId: 'streaming-direct'
    })
    expect(trigger?.subQueries?.[0]).toBe(expected + ' verse 5')
  })

  it('retains throttled streaming-direct finals and anchors orphan verse continuations (VRS-356)', () => {
    let now = 1000
    const assembler = new UtteranceAssembler({ clock: { nowMs: () => now } })
    const first = 'Praise the Lord everyone.'
    const second = `${first} Please welcome our guests.`
    // First non-cue final emits at t=1000
    expect(
      assembler.ingest({
        ...snapshotWithCommitted(first, '', { previousCommitted: '', committedText: first }),
        policyId: 'streaming-direct'
      })
    ).not.toBeNull()

    // Second non-cue final within 800 ms throttle is throttled (returns null)
    now += 200
    expect(
      assembler.ingest({
        ...snapshotWithCommitted(second, '', { previousCommitted: first, committedText: second }),
        policyId: 'streaming-direct'
      })
    ).toBeNull()

    // Third final at t=2000 still includes the throttled second segment via lastEmittedCommittedLength
    now += 800
    const third = `${second} Turn to Romans chapter 8 verse 1.`
    const t3 = assembler.ingest({
      ...snapshotWithCommitted(third, '', { previousCommitted: second, committedText: third }),
      policyId: 'streaming-direct'
    })
    expect(t3).not.toBeNull()
    expect(t3!.subQueries?.join(' ')).toContain('Please welcome our guests.')
    expect(t3!.subQueries?.join(' ')).toContain('Romans chapter 8 verse 1.')

    // Orphan "verse 28" continuation anchors to trailing "Romans chapter 8"
    now += 900
    const fourth = `${third} And verse 28 says all things work together.`
    const t4 = assembler.ingest({
      ...snapshotWithCommitted(fourth, '', { previousCommitted: third, committedText: fourth }),
      policyId: 'streaming-direct'
    })
    expect(t4).not.toBeNull()
    expect(t4!.subQueries?.[0]).toContain('Romans chapter 8')
    expect(t4!.subQueries?.[0]).toContain('verse 28')
    expect(
      parseEmbeddedSpokenReferences(t4!.subQueries![0], resolveTestBook).flatMap(
        (r) => r.canonicalIds
      )
    ).toContain('ROM.8.28')

    // Punctuated "John 3:16." + "And verse 17" strips :16. and resolves JHN.3.17 (not JHN.3.16)
    now += 900
    const fifth = `${fourth} Turn to John 3:16.`
    expect(
      assembler.ingest({
        ...snapshotWithCommitted(fifth, '', { previousCommitted: fourth, committedText: fifth }),
        policyId: 'streaming-direct'
      })
    ).not.toBeNull()

    now += 900
    const sixth = `${fifth} And verse 17 says God did not send his Son to condemn the world.`
    const t6 = assembler.ingest({
      ...snapshotWithCommitted(sixth, '', { previousCommitted: fifth, committedText: sixth }),
      policyId: 'streaming-direct'
    })
    expect(t6).not.toBeNull()
    const parsedSixth = parseEmbeddedSpokenReferences(t6!.subQueries![0], resolveTestBook).flatMap(
      (r) => r.canonicalIds
    )
    expect(parsedSixth).toContain('JHN.3.17')
    expect(parsedSixth).not.toContain('JHN.3.16')

    // Comma-trailing "Turn to John 3:16, for God..." + "And verse 17" also resolves JHN.3.17 (not JHN.3.16)
    now += 900
    const seventh = `${sixth} Turn to John 3:16, for God so loved the world.`
    expect(
      assembler.ingest({
        ...snapshotWithCommitted(seventh, '', { previousCommitted: sixth, committedText: seventh }),
        policyId: 'streaming-direct'
      })
    ).not.toBeNull()

    now += 900
    const eighth = `${seventh} And verse 17 continues the thought.`
    const t8 = assembler.ingest({
      ...snapshotWithCommitted(eighth, '', { previousCommitted: seventh, committedText: eighth }),
      policyId: 'streaming-direct'
    })
    expect(t8).not.toBeNull()
    const parsedEighth = parseEmbeddedSpokenReferences(t8!.subQueries![0], resolveTestBook).flatMap(
      (r) => r.canonicalIds
    )
    expect(parsedEighth).toContain('JHN.3.17')
    expect(parsedEighth).not.toContain('JHN.3.16')
  })

  it('recognizes abbreviated citations end-to-end and aligns local-agreement-2 scanOrigin to word boundaries (VRS-356)', () => {
    let now = 1000
    const assembler = new UtteranceAssembler({ clock: { nowMs: () => now } })

    // Abbreviated citations bypass 800 ms throttle and stay intact in subQueries
    const first = 'Read Gen. 1:1 and Ps. 23:1.'
    const t1 = assembler.ingest({
      ...snapshotWithCommitted(first, '', { previousCommitted: '', committedText: first }),
      policyId: 'streaming-direct'
    })
    expect(t1).not.toBeNull()

    now += 100
    const second = `${first} Turn to 1 Cor. 13:4.`
    const t2 = assembler.ingest({
      ...snapshotWithCommitted(second, '', { previousCommitted: first, committedText: second }),
      policyId: 'streaming-direct'
    })
    expect(t2).not.toBeNull()
    expect(t2!.queryText).toContain('1 Cor. 13:4')

    // local-agreement-2 scanOrigin -120 lookback snaps to whitespace instead of slicing mid-word
    const laAssembler = new UtteranceAssembler({ clock: { nowMs: () => now } })
    const longPrefix = `${'alpha '.repeat(22)}John`
    const firstLa = `${longPrefix} 3:16 is clear.`
    expect(
      laAssembler.ingest({
        ...snapshotWithCommitted(firstLa, '', { previousCommitted: '', committedText: firstLa }),
        policyId: 'local-agreement-2'
      })
    ).not.toBeNull()

    now += 900
    const filler = Array.from({ length: 40 }, (_, i) => `term${i}`).join(' ')
    const secondLa = `${firstLa} ${filler} Also Romans 8:28.`
    const tLa2 = laAssembler.ingest({
      ...snapshotWithCommitted(secondLa, '', {
        previousCommitted: firstLa,
        committedText: secondLa
      }),
      policyId: 'local-agreement-2'
    })
    expect(tLa2).not.toBeNull()
    expect(tLa2!.subQueries?.[0]?.startsWith('lpha')).toBe(false)
    expect(tLa2!.subQueries?.some((q) => q.includes('Romans 8:28'))).toBe(true)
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

it('suppresses non-final 3-word fragments without reference cues and emits once clause completes (VRS-363)', () => {
  let now = 0
  const assembler = new UtteranceAssembler({ clock: { nowMs: () => now } })

  // 3-word partial fragment ("Let every man", no revision, no reference cue) must NOT trigger immediately
  expect(assembler.ingest(snapshotWithCommitted('Let every man'))).toBeNull()

  // Completing the clause (>= 4 words) emits the full phrase immediately
  now += 400
  const completed = assembler.ingest(snapshotWithCommitted('Let every man be swift to hear'))
  expect(completed).not.toBeNull()
  expect(completed!.queryText).toBe('Let every man be swift to hear')

  // Unchanged 3-word snapshot past pause/throttle falls through to 'pause' (not permanently shadowed)
  let pauseNow = 0
  const pauseAssembler = new UtteranceAssembler({ clock: { nowMs: () => pauseNow } })
  expect(pauseAssembler.ingest(snapshotWithCommitted('Let every man'))).toBeNull()
  pauseNow += 900
  const pausedTrigger = pauseAssembler.ingest(snapshotWithCommitted('Let every man'))
  expect(pausedTrigger).not.toBeNull()
  expect(pausedTrigger?.reason).toBe('pause')
  expect(pausedTrigger?.queryText).toBe('Let every man')

  // Short explicit reference ("John 3:16") still emits immediately
  const refAssembler = new UtteranceAssembler({ clock: { nowMs: () => 0 } })
  expect(refAssembler.ingest(snapshotWithCommitted('John 3:16'))).not.toBeNull()

  // Finalized short literal verse ("Jesus wept") with revision still emits immediately
  const shortFinalAssembler = new UtteranceAssembler({ clock: { nowMs: () => 0 } })
  expect(
    shortFinalAssembler.ingest(
      snapshotWithCommitted('Jesus wept', '', {
        previousCommitted: '',
        committedText: 'Jesus wept'
      })
    )
  ).not.toBeNull()
})
