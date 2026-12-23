import {
  VerseFollowAlongTracker,
  normalizeVerseTokens
} from '../../../src/shared/liveSuggestions/verseFollowAlong'

describe('VerseFollowAlongTracker', () => {
  it('strips continuous verse markers, diacritics, and punctuation during normalization', () => {
    expect(normalizeVerseTokens('[21] And Elijah came, unto all the people;')).toEqual([
      'and',
      'elijah',
      'came',
      'unto',
      'all',
      'the',
      'people'
    ])
  })

  it('never advances on a mid-verse pause or 30-second commentary digression', () => {
    const tracker = new VerseFollowAlongTracker()
    tracker.reset({
      slideId: 'v21',
      currentVerseText:
        'And Elijah came unto all the people, and said, How long halt ye between two opinions?',
      nextVerseText:
        'Then said Elijah unto the people, I, even I only, remain a prophet of the Lord',
      anchoredAtMs: 0,
      baselineCommittedText: ''
    })

    const r1 = tracker.ingest({
      committedText: 'And Elijah came unto all the people',
      provisionalTail: '',
      nowMs: 2000
    })
    expect(r1.action).toBe('none')

    // 25 seconds of preaching commentary without finishing the verse
    const r2 = tracker.ingest({
      committedText:
        'And Elijah came unto all the people. Now pause and think about what that means for our families today in this city.',
      provisionalTail: '',
      nowMs: 27000
    })
    expect(r2.action).toBe('none')
  })

  it('advances on tail completion + N+1 opening and enforces cooldown against double-advance', () => {
    const tracker = new VerseFollowAlongTracker()
    tracker.reset({
      slideId: 'v21',
      currentVerseText: 'How long halt ye between two opinions if the Lord be God follow him',
      nextVerseText: 'Then said Elijah unto the people I even I only remain',
      anchoredAtMs: 0,
      baselineCommittedText: 'prior sermon text '
    })

    const hit = tracker.ingest({
      committedText: 'prior sermon text if the Lord be God follow him Then said Elijah',
      provisionalTail: '',
      nowMs: 2000
    })
    expect(hit.action).toBe('advance')
    expect(hit.reason).toBe('tail_and_next_opening')

    // Immediate repeated phrase / ASR revision must NOT double-advance
    const dup = tracker.ingest({
      committedText:
        'prior sermon text if the Lord be God follow him Then said Elijah unto the people',
      provisionalTail: '',
      nowMs: 2400
    })
    expect(dup.action).toBe('none')
    expect(dup.reason).toBe('cooldown')
  })

  it('handles short verses like John 11:35 without false-triggering on a single word', () => {
    const tracker = new VerseFollowAlongTracker()
    tracker.reset({
      slideId: 'john-11-35',
      currentVerseText: 'Jesus wept.',
      nextVerseText: 'Then said the Jews behold how he loved him',
      anchoredAtMs: 0,
      baselineCommittedText: ''
    })

    const partial = tracker.ingest({
      committedText: 'Jesus',
      provisionalTail: '',
      nowMs: 2000
    })
    expect(partial.action).toBe('none')

    const fullWithNext = tracker.ingest({
      committedText: 'Jesus wept Then said the Jews',
      provisionalTail: '',
      nowMs: 3000
    })
    expect(fullWithNext.action).toBe('advance')
  })

  it('confirms tail-only boundary when nextVerseText is null (single-verse fetch path)', () => {
    const tracker = new VerseFollowAlongTracker()
    tracker.reset({
      slideId: 'v1',
      currentVerseText: 'For God so loved the world that he gave his only begotten Son',
      nextVerseText: null,
      anchoredAtMs: 0,
      baselineCommittedText: ''
    })

    const first = tracker.ingest({
      committedText: 'that he gave his only begotten Son',
      provisionalTail: '',
      nowMs: 2000
    })
    expect(first.action).toBe('none')
    expect(first.reason).toBe('awaiting_tail_confirm')

    const repeat = tracker.ingest({
      committedText: 'that he gave his only begotten Son',
      provisionalTail: '',
      nowMs: 2800
    })
    expect(repeat.action).toBe('none')
    const confirm = tracker.ingest({
      committedText: 'that he gave his only begotten Son that whosoever',
      provisionalTail: '',
      nowMs: 3000
    })
    expect(confirm.action).toBe('advance')
    expect(confirm.reason).toBe('tail_completed_boundary')
  })

  it('recovers cleanly on stabilizer reset, supports setNextVerseText without losing dwell/speech, and triggers next_opening_strong', () => {
    const tracker = new VerseFollowAlongTracker()
    tracker.reset({
      slideId: 'v1',
      currentVerseText: 'The Lord is my shepherd I shall not want he maketh me to lie down',
      nextVerseText: null,
      anchoredAtMs: 1000,
      baselineCommittedText: 'some very long previous sermon segment that was reset'
    })

    // Enforces minDwellAfterAnchorMs even after setNextVerseText updates N+1 asynchronously
    tracker.setNextVerseText('He restoreth my soul he leadeth me in the paths of righteousness')
    const tooEarly = tracker.ingest({
      committedText: 'The Lord is my shepherd I shall not want He restoreth my soul',
      provisionalTail: '',
      nowMs: 1500
    })
    expect(tooEarly.action).toBe('none')
    expect(tooEarly.reason).toBe('min_dwell')

    // After dwell, fresh speech after stabilizer reset triggers next_opening_strong
    const afterDwell = tracker.ingest({
      committedText: 'The Lord is my shepherd I shall not want He restoreth my soul',
      provisionalTail: '',
      nowMs: 2200
    })
    expect(afterDwell.action).toBe('advance')
    expect(afterDwell.reason).toBe('next_opening_strong')
  })
})

describe('ordered evidence across a verse boundary', () => {
  const verse =
    'Wherefore take unto you the whole armour of God that ye may be able to withstand in the evil day and having done all to stand'
  const next = 'Stand therefore having your loins girt about with truth'
  it.each([
    [
      'the whole armour of God that ye may be able to withstand in the evil day and done all to stand stand therefore having your',
      'advance'
    ],
    ['and having done all to stand therefore having your', 'none'],
    ['stand therefore having your and having done all to stand', 'none'],
    ['and having done all to stand', 'none'],
    ['having done all to stand and listen to what that means today', 'none'],
    ['stand therefore having your', 'none']
  ])('scores %s', (committedText, expected) => {
    const tracker = new VerseFollowAlongTracker()
    tracker.reset({ slideId: '13', currentVerseText: verse, nextVerseText: next, anchoredAtMs: 0 })
    expect(tracker.ingest({ committedText, provisionalTail: '', nowMs: 3000 }).action).toBe(
      expected
    )
    if (expected === 'none') {
      expect(
        tracker.ingest({ committedText, provisionalTail: 'listen church', nowMs: 6000 }).action
      ).toBe('none')
    }
  })
})
