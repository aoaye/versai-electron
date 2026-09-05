/**
 * VRS-279 — scoring correctness (FAR/FRR/EER, open-set, top-k) on hand-built
 * fixtures. Real synthetic runs are covered by adapters + gates tests; here
 * we pin the maths against small deterministic inputs so a bug in the sweep
 * is caught even when adapter numbers happen to look reasonable.
 */

import {
  computeCalibrationError,
  computeFarFrrEer,
  computeOpenSetMetrics,
  computeSessionDrift,
  computeTopK,
  type ScoredTrial
} from '../../../scripts/recognition-benchmark/src/scoring'
import type { RecognitionTrialSample } from '../../../scripts/recognition-benchmark/src/corpus'

function trial(
  overrides: Partial<RecognitionTrialSample> & Pick<RecognitionTrialSample, 'id' | 'speakerId'>
): RecognitionTrialSample {
  return {
    id: overrides.id,
    speakerId: overrides.speakerId,
    dimensions: overrides.dimensions ?? {
      mic: 'lav',
      room: 'dry',
      noise: 'quiet',
      sessionAge: 'sameSession',
      language: 'english'
    },
    fingerprint: overrides.fingerprint ?? {
      vector: [0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1],
      durationMs: 1500
    }
  }
}

function scored(
  trialSample: RecognitionTrialSample,
  candidates: Array<{ speakerId: string; score: number }>,
  unknown = false
): ScoredTrial {
  return {
    trial: trialSample,
    result: {
      unknown,
      candidates,
      unknownThreshold: 0.5
    },
    processingMs: 5
  }
}

describe('recognition scoring maths (VRS-279)', () => {
  it('computes top-1 / top-5 accuracy from candidate ordering', () => {
    const samples: ScoredTrial[] = [
      scored(trial({ id: 't1', speakerId: 'a' }), [
        { speakerId: 'a', score: 0.9 },
        { speakerId: 'b', score: 0.5 }
      ]),
      scored(trial({ id: 't2', speakerId: 'b' }), [
        { speakerId: 'c', score: 0.7 },
        { speakerId: 'b', score: 0.4 }
      ]),
      scored(trial({ id: 't3', speakerId: 'c' }), [{ speakerId: 'd', score: 0.9 }])
    ]
    const { top1, top5 } = computeTopK(samples)
    expect(top1).toBeCloseTo(1 / 3, 4)
    // top-5 hits: t1 (a in top 1), t2 (b in top 2), t3 (c missing).
    expect(top5).toBeCloseTo(2 / 3, 4)
  })

  it('computes open-set unknown-reject and false-accept rates over null-speaker trials only', () => {
    const samples: ScoredTrial[] = [
      // Enrolled speaker trials should be ignored by open-set metric.
      scored(trial({ id: 'e1', speakerId: 'a' }), [{ speakerId: 'a', score: 0.9 }]),
      // Unknown trials: 2 rejected + 1 falsely accepted → reject rate 2/3.
      scored(trial({ id: 'u1', speakerId: null }), [{ speakerId: 'a', score: 0.1 }], true),
      scored(trial({ id: 'u2', speakerId: null }), [{ speakerId: 'a', score: 0.1 }], true),
      scored(trial({ id: 'u3', speakerId: null }), [{ speakerId: 'a', score: 0.9 }], false)
    ]
    const open = computeOpenSetMetrics(samples)
    expect(open.openSetSampleCount).toBe(3)
    expect(open.openSetUnknownReject).toBeCloseTo(2 / 3, 4)
    expect(open.openSetUnknownFalseAccept).toBeCloseTo(1 / 3, 4)
  })

  it('computeFarFrrEer sweeps a threshold and returns the equal-error crossover', () => {
    // Genuine trials that scored very high; impostor scores that are always
    // low. EER should be near 0 at a mid-range threshold.
    const genuine: ScoredTrial[] = ['a', 'b', 'c'].map((sp, i) =>
      scored(trial({ id: `g-${i}`, speakerId: sp }), [
        { speakerId: sp, score: 0.95 },
        { speakerId: 'z', score: 0.1 }
      ])
    )
    const { far, frr, eer } = computeFarFrrEer(genuine)
    expect(far).toBeLessThan(0.2)
    expect(frr).toBeLessThan(0.2)
    expect(eer).toBeLessThan(0.2)
  })

  it('computeFarFrrEer returns 0/0/0 when there are no impostor observations', () => {
    // Only one candidate → no impostor comparisons; the crossover is trivial.
    const trials: ScoredTrial[] = [
      scored(trial({ id: 'x', speakerId: 'a' }), [{ speakerId: 'a', score: 0.9 }])
    ]
    const result = computeFarFrrEer(trials)
    expect(result.far).toBe(0)
    expect(result.frr).toBe(0)
    expect(result.eer).toBe(0)
  })

  it('computeCalibrationError penalises overconfident bins', () => {
    const overconfident: ScoredTrial[] = Array.from({ length: 10 }).map((_, i) =>
      scored(trial({ id: `oc-${i}`, speakerId: 'a' }), [
        // 10 trials with confidence 0.9 but all wrong → high ECE
        { speakerId: 'b', score: 0.9 }
      ])
    )
    const wellCalibrated: ScoredTrial[] = Array.from({ length: 10 }).map((_, i) =>
      scored(trial({ id: `wc-${i}`, speakerId: 'a' }), [{ speakerId: 'a', score: 0.9 }])
    )
    expect(computeCalibrationError(overconfident)).toBeGreaterThan(
      computeCalibrationError(wellCalibrated)
    )
  })

  it('computeSessionDrift returns non-negative delta between sameSession and nextMonth FAR', () => {
    const same: ScoredTrial[] = [
      scored(
        trial({
          id: 's1',
          speakerId: 'a',
          dimensions: {
            mic: 'lav',
            room: 'dry',
            noise: 'quiet',
            sessionAge: 'sameSession',
            language: 'english'
          }
        }),
        [
          { speakerId: 'a', score: 0.9 },
          { speakerId: 'b', score: 0.1 }
        ]
      )
    ]
    const later: ScoredTrial[] = [
      scored(
        trial({
          id: 'l1',
          speakerId: 'a',
          dimensions: {
            mic: 'lav',
            room: 'dry',
            noise: 'quiet',
            sessionAge: 'nextMonth',
            language: 'english'
          }
        }),
        [
          { speakerId: 'a', score: 0.9 },
          { speakerId: 'b', score: 0.9 } // impostor above 0.75 → drift
        ]
      )
    ]
    const drift = computeSessionDrift([...same, ...later])
    expect(drift).toBeGreaterThan(0)
    expect(drift).toBeLessThanOrEqual(1)
  })
})
