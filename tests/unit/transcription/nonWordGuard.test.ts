import {
  cleanDisplayTranscriptWords,
  stripNonSpeechTags
} from '../../../src/main/transcription/nonWordGuard'

describe('nonWordGuard', () => {
  it('repairs multi-hyphen BPE fragments into known or allowlisted words', () => {
    expect(cleanDisplayTranscriptWords('we had an o-case-shun-al holiday')).toBe(
      'we had an occasional holiday'
    )
    expect(cleanDisplayTranscriptWords('open ha-bak-kuk today', new Set(['habakkuk']))).toBe(
      'open habakkuk today'
    )
  })

  it('repairs known ASR non-word garbles while preserving surrounding punctuation', () => {
    expect(cleanDisplayTranscriptWords('look at the truscruit in the chancutra window')).toBe(
      'look at the transcript in the transcription window'
    )
    expect(cleanDisplayTranscriptWords('the trust gripts are visible')).toBe(
      'the transcript are visible'
    )
    expect(cleanDisplayTranscriptWords('Truscruit, read scritpure!')).toBe(
      'Transcript, read scripture!'
    )
    expect(cleanDisplayTranscriptWords('')).toBe('')
  })

  it('preserves valid English words, inflections, compounds, numbers, and allowlisted terms', () => {
    const allowlist = new Set(['habakkuk', 'maranatha', 'corinthians'])
    const input =
      'we prayed shared served closed word-for-word face-to-face with player server writer places pastors spirits habakkuk 3 16 maranatha'
    expect(cleanDisplayTranscriptWords(input, allowlist)).toBe(input)
  })

  it('strips closed and unclosed non-speech tags across transcripts', () => {
    expect(stripNonSpeechTags('(blank audio)')).toBe('')
    expect(stripNonSpeechTags('(BLA')).toBe('')
    expect(stripNonSpeechTags('(')).toBe('')
    expect(stripNonSpeechTags('Open to John 3:16 (buzzing) (birds chirping) [MUSIC] (BLA')).toBe(
      'Open to John 3:16'
    )
    expect(cleanDisplayTranscriptWords('we prayed *music playing* ♪ today (blank audio')).toBe(
      'we prayed today'
    )
  })
})
