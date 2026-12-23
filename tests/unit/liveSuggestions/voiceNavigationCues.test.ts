import {
  VoiceNavigationCueGuard,
  detectVoiceNavigationCue
} from '../../../src/shared/liveSuggestions/voiceNavigationCues'

describe('voiceNavigationCues', () => {
  const baseCtx = { enabled: true, isScriptureLive: true, nowMs: 1000 }

  it('detects all explicit multi-word navigation and relative chapter/verse jump intents', () => {
    expect(detectVoiceNavigationCue('next verse', baseCtx)?.intent).toEqual({
      type: 'next_verse'
    })
    expect(detectVoiceNavigationCue("let's go to the next verse", baseCtx)?.intent).toEqual({
      type: 'next_verse'
    })
    expect(detectVoiceNavigationCue('previous verse', baseCtx)?.intent).toEqual({
      type: 'prev_verse'
    })
    expect(detectVoiceNavigationCue('go back', baseCtx)?.intent).toEqual({ type: 'go_back' })
    expect(detectVoiceNavigationCue('go back to the previous passage', baseCtx)?.intent).toEqual({
      type: 'go_back'
    })
    expect(detectVoiceNavigationCue('return to the previous passage', baseCtx)?.intent).toEqual({
      type: 'go_back'
    })
    expect(detectVoiceNavigationCue('jump to verse 14', baseCtx)?.intent).toEqual({
      type: 'jump_to_verse',
      verse: 14
    })
    expect(detectVoiceNavigationCue('look at verse fourteen', baseCtx)?.intent).toEqual({
      type: 'jump_to_verse',
      verse: 14
    })
    expect(detectVoiceNavigationCue('jump to verse twenty-three', baseCtx)?.intent).toEqual({
      type: 'jump_to_verse',
      verse: 23
    })
    expect(detectVoiceNavigationCue('beginning of the chapter', baseCtx)?.intent).toEqual({
      type: 'chapter_start'
    })
    expect(detectVoiceNavigationCue('end of the chapter', baseCtx)?.intent).toEqual({
      type: 'chapter_end'
    })
    expect(
      detectVoiceNavigationCue('first verse of the previous chapter', baseCtx)?.intent
    ).toEqual({
      type: 'prev_chapter_start'
    })
    expect(detectVoiceNavigationCue('last verse of the previous chapter', baseCtx)?.intent).toEqual(
      {
        type: 'prev_chapter_end'
      }
    )
  })

  it('waits for complete chapter commands and disambiguates partials before deduplication', () => {
    for (const [text, intent] of [
      ['chapter 5', { type: 'jump_to_chapter', chapter: 5 }],
      ['turn to chapter twenty three', { type: 'jump_to_chapter', chapter: 23 }],
      ['previous chapter', { type: 'prev_chapter' }],
      ['next chapter', { type: 'next_chapter' }],
      ['go back to the previous scripture', { type: 'prev_scripture' }],
      ['let’s have this in the ASV', { type: 'switch_translation', targetTranslationQuery: 'asv' }],
      ['go back to the previous version', { type: 'prev_translation' }]
    ] as const) {
      const guard = new VoiceNavigationCueGuard()
      const ctx = { ...baseCtx, precedingSpeechGapMs: 900, utteranceId: 'command' }
      const prefix = text.startsWith('go back') ? 'go back' : text.split(' ')[0]!
      expect(guard.evaluate(prefix, { ...ctx, isEndpointOrFinal: false })).toBeNull()
      expect(guard.evaluate(text, { ...ctx, isEndpointOrFinal: true })?.intent).toEqual(intent)
      expect(guard.evaluate(text, { ...ctx, nowMs: 5000 })).toBeNull()
    }
    for (const text of [
      'chapter 151',
      'chapter 0',
      'next chapter of your life',
      'chapter five verse three',
      'Ephesians chapter five',
      'our previous scripture is important',
      'next chapter in the book'
    ]) {
      expect(detectVoiceNavigationCue(text, baseCtx)).toBeNull()
    }
    expect(
      detectVoiceNavigationCue('chapter twenty', { ...baseCtx, isEndpointOrFinal: false })
    ).toBeNull()
  })

  it('gates short cues on >= 600ms speech gap or recent live-verse reading', () => {
    expect(detectVoiceNavigationCue('next', { ...baseCtx, precedingSpeechGapMs: 300 })).toBeNull()
    expect(
      detectVoiceNavigationCue('next', { ...baseCtx, precedingSpeechGapMs: 650 })?.intent
    ).toEqual({ type: 'next_verse' })
    expect(
      detectVoiceNavigationCue('move on', { ...baseCtx, recentlyReadLiveVerse: true })?.intent
    ).toEqual({ type: 'next_verse' })
    expect(
      detectVoiceNavigationCue('keep going', { ...baseCtx, precedingSpeechGapMs: 700 })?.intent
    ).toEqual({ type: 'next_verse' })
    expect(
      detectVoiceNavigationCue('okay next week we start early', {
        ...baseCtx,
        precedingSpeechGapMs: 900
      })
    ).toBeNull()
  })

  it('rejects false triggers in preaching narrative and when disabled or no scripture is live', () => {
    const adversarial = [
      'next week we have baptism',
      'the next verse of the song says grace',
      'please go back to your seats',
      'Romans 8 verse 1',
      'we will move on to our second point',
      'keep going in faith every day',
      'go back to Egypt in your mind',
      'jump to verse 999'
    ]
    for (const sentence of adversarial) {
      expect(
        detectVoiceNavigationCue(sentence, {
          ...baseCtx,
          precedingSpeechGapMs: 1200,
          recentlyReadLiveVerse: true
        })
      ).toBeNull()
    }
    expect(detectVoiceNavigationCue('next verse', { ...baseCtx, enabled: false })).toBeNull()
    expect(
      detectVoiceNavigationCue('next verse', { ...baseCtx, isScriptureLive: false })
    ).toBeNull()
    // Prior preaching clause must not suppress a valid trailing directive
    expect(
      detectVoiceNavigationCue('We sang the last verse of the song. Next verse.', baseCtx)?.intent
    ).toEqual({ type: 'next_verse' })
  })

  it('gates jump_to_verse on endpoint/final to avoid partial number truncation', () => {
    expect(
      detectVoiceNavigationCue('jump to verse twenty', {
        ...baseCtx,
        isEndpointOrFinal: false
      })
    ).toBeNull()
    expect(
      detectVoiceNavigationCue('jump to verse twenty three', {
        ...baseCtx,
        isEndpointOrFinal: true
      })?.intent
    ).toEqual({ type: 'jump_to_verse', verse: 23 })
  })

  it('deduplicates Pass-1 partial -> Pass-1 endpoint -> Pass-2 final by utteranceId and enforces cooldown', () => {
    const guard = new VoiceNavigationCueGuard({ cooldownMs: 1200 })

    const p1 = guard.evaluate('next verse', {
      ...baseCtx,
      utteranceId: 'utt-1',
      nowMs: 1000
    })
    expect(p1?.intent).toEqual({ type: 'next_verse' })

    // Same utterance endpoint & Pass-2 final must NOT double-fire
    expect(
      guard.evaluate('next verse', { ...baseCtx, utteranceId: 'utt-1', nowMs: 2500 })
    ).toBeNull()
    expect(
      guard.evaluate('Next verse.', { ...baseCtx, utteranceId: 'utt-1', nowMs: 4000 })
    ).toBeNull()

    // Different utterance inside cooldown is suppressed; after cooldown it succeeds
    expect(
      guard.evaluate('next verse', { ...baseCtx, utteranceId: 'utt-2', nowMs: 1800 })
    ).toBeNull()
    expect(
      guard.evaluate('next verse', { ...baseCtx, utteranceId: 'utt-3', nowMs: 2300 })?.intent
    ).toEqual({ type: 'next_verse' })
  })

  it('detects switch_translation and prev_translation cues with endpoint gating and no false cooldowns (VRS-361)', () => {
    const installed = [
      { id: 'kjv', name: 'King James Version' },
      { id: 'niv', name: 'New International Version' },
      { id: 'nlt', name: 'New Living Translation' }
    ]
    const ctx = { ...baseCtx, installedTranslations: installed, isEndpointOrFinal: true }

    expect(detectVoiceNavigationCue("let's see that in the NIV", ctx)?.intent).toEqual({
      type: 'switch_translation',
      targetTranslationQuery: 'niv'
    })
    expect(detectVoiceNavigationCue('show that in NLT', ctx)?.intent).toEqual({
      type: 'switch_translation',
      targetTranslationQuery: 'nlt'
    })
    expect(detectVoiceNavigationCue('open that in n i v', ctx)?.intent).toEqual({
      type: 'switch_translation',
      targetTranslationQuery: 'n i v'
    })
    expect(
      detectVoiceNavigationCue('read this in the New International Version', ctx)?.intent
    ).toEqual({
      type: 'switch_translation',
      targetTranslationQuery: 'new international version'
    })
    expect(detectVoiceNavigationCue('switch to Douay-Rheims', ctx)?.intent).toEqual({
      type: 'switch_translation',
      targetTranslationQuery: 'douay rheims'
    })
    expect(detectVoiceNavigationCue('go back to the previous version', ctx)?.intent).toEqual({
      type: 'prev_translation'
    })
    expect(detectVoiceNavigationCue('previous translation', ctx)?.intent).toEqual({
      type: 'prev_translation'
    })

    // Partials must wait for endpoint/final so "New" doesn't misfire before "New International Version"
    expect(
      detectVoiceNavigationCue("let's see that in the NIV", { ...ctx, isEndpointOrFinal: false })
    ).toBeNull()

    // Adversarial preaching phrases must return null AND not consume guard cooldown
    const guard = new VoiceNavigationCueGuard({ cooldownMs: 1200 })
    const negatives = [
      'switch to the next point',
      'read that in your heart',
      'show that in the version of the story',
      'open that in faith'
    ]
    for (const phrase of negatives) {
      expect(guard.evaluate(phrase, { ...ctx, utteranceId: phrase, nowMs: 1000 })).toBeNull()
    }
    // Immediately following valid cue is NOT blocked by cooldown
    expect(
      guard.evaluate('switch to NIV', { ...ctx, utteranceId: 'valid-1', nowMs: 1050 })?.intent
    ).toEqual({ type: 'switch_translation', targetTranslationQuery: 'niv' })

    // Duplicate Pass-2 final for the same utteranceId must NOT double-fire
    expect(
      guard.evaluate('Switch to NIV.', { ...ctx, utteranceId: 'valid-1', nowMs: 3000 })
    ).toBeNull()
  })
})
