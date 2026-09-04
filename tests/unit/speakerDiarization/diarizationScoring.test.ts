/**
 * VRS-275 — DER scoring edge cases (music / false-alarm honesty).
 */

import { scoreSession } from '../../../scripts/diarization-benchmark/src/scoring'
import type { DiarizationSyntheticSession } from '../../../scripts/diarization-benchmark/src/corpus'

describe('diarization scoring (VRS-275)', () => {
  it('counts false alarms on music frames even when overlap speech painted first', () => {
    // Gold: speech 0–400ms, overlap speech extending into 400–600ms, then music 400–800ms.
    // Raster paints overlap first then music; music must clear speakerId so FA is counted.
    const session: DiarizationSyntheticSession = {
      id: 'score-music-fa',
      durationMs: 800,
      speakerIds: ['spk-1', 'spk-2'],
      gold: [
        { startMs: 0, endMs: 400, speakerId: 'spk-1', overlap: false, music: false },
        { startMs: 200, endMs: 600, speakerId: 'spk-2', overlap: true, music: false },
        { startMs: 400, endMs: 800, speakerId: null, overlap: false, music: true }
      ],
      dimensions: {
        room: 'quiet',
        noise: 'none',
        music: 'instrumental',
        language: 'en',
        channel: 'mono'
      },
      fingerprint: 'test-music-fa'
    }

    // Predict speech across the whole session (including the music region).
    const score = scoreSession(
      session,
      [{ startMs: 0, endMs: 800, speakerId: 'spk-1', overlap: false, unknown: false }],
      10
    )

    // Without the fix, music frames retained spk-2 and FA stayed 0 while DER undercounted.
    expect(score.der).toBeGreaterThan(0)
    // Music region is ~400ms of 800ms → half the frames should contribute FA relative to speech.
    // Assert via DER composition: predicting speech on music must inflate error vs perfect speech-only.
    const perfectOnSpeech = scoreSession(
      session,
      [
        { startMs: 0, endMs: 400, speakerId: 'spk-1', overlap: false, unknown: false },
        { startMs: 400, endMs: 800, speakerId: null, overlap: false, unknown: false }
      ],
      10
    )
    expect(score.der).toBeGreaterThan(perfectOnSpeech.der)
  })
})
