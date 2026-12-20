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
})
