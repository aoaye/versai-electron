import {
  evaluateCueTick,
  makeSequenceCue,
  migrateTimecodeCuesProfile,
  type CueSequence
} from '../../../src/shared/timecodeCues'

function seq(over?: Partial<CueSequence> & { cues?: CueSequence['cues'] }): CueSequence {
  return {
    sequenceId: 'seq-1',
    title: 'Test',
    armed: true,
    armedServiceRunId: 'run-1',
    cues: [],
    ...over
  }
}

describe('evaluateCueTick (VRS-236)', () => {
  it('does not fire until the sequence is armed', () => {
    const cue = makeSequenceCue({
      id: 'c1',
      commandId: 'live.take',
      idempotencyKey: 'k1',
      trigger: { kind: 'service_time', serviceUs: 1_000_000 },
      armState: 'armed',
      graceUs: 200_000
    })
    const result = evaluateCueTick({
      sequence: seq({ armed: false, cues: [cue] }),
      serviceUs: 1_050_000,
      nowMs: 1,
      suspended: false
    })
    expect(result.fires).toHaveLength(0)
    expect(result.skips.every((s) => s.reason === 'sequence_disarmed')).toBe(true)
  })

  it('fires within grace and marks fired (duplicate suppression via armState)', () => {
    const cue = makeSequenceCue({
      id: 'c1',
      commandId: 'live.take',
      idempotencyKey: 'k1',
      trigger: { kind: 'service_time', serviceUs: 1_000_000 },
      armState: 'armed',
      graceUs: 200_000
    })
    const first = evaluateCueTick({
      sequence: seq({ cues: [cue] }),
      serviceUs: 1_050_000,
      nowMs: 1,
      suspended: false
    })
    expect(first.fires).toHaveLength(1)
    expect(first.fires[0]?.armState).toBe('fired')

    const second = evaluateCueTick({
      sequence: seq({ cues: first.updatedCues }),
      serviceUs: 1_060_000,
      nowMs: 2,
      suspended: false
    })
    expect(second.fires).toHaveLength(0)
    expect(second.skips.some((s) => s.reason === 'already_fired')).toBe(true)
  })

  it('applies late skip / cancel / fire_within_grace policies', () => {
    const base = {
      commandId: 'live.take' as const,
      trigger: { kind: 'service_time' as const, serviceUs: 1_000_000 },
      armState: 'armed' as const,
      graceUs: 100_000
    }
    const skipCue = makeSequenceCue({
      ...base,
      id: 'skip',
      idempotencyKey: 'ks',
      latePolicy: 'skip'
    })
    const cancelCue = makeSequenceCue({
      ...base,
      id: 'cancel',
      idempotencyKey: 'kc',
      latePolicy: 'cancel'
    })
    const fireGrace = makeSequenceCue({
      ...base,
      id: 'fg',
      idempotencyKey: 'kf',
      latePolicy: 'fire_within_grace'
    })
    const late = evaluateCueTick({
      sequence: seq({ cues: [skipCue, cancelCue, fireGrace] }),
      serviceUs: 1_500_000,
      nowMs: 1,
      suspended: false
    })
    expect(late.fires).toHaveLength(0)
    expect(late.skips.find((s) => s.cueId === 'skip')?.reason).toBe('late_skip')
    expect(late.skips.find((s) => s.cueId === 'cancel')?.reason).toBe('late_cancel')
    expect(late.updatedCues.find((c) => c.id === 'cancel')?.armState).toBe('cancelled')
    expect(late.skips.find((s) => s.cueId === 'fg')?.reason).toBe('late_beyond_grace')
  })

  it('suspends on mapped_external uncertainty beyond grace or missing conversion', () => {
    const cue = makeSequenceCue({
      id: 'm1',
      commandId: 'live.take',
      idempotencyKey: 'km',
      armState: 'armed',
      graceUs: 50_000,
      trigger: {
        kind: 'mapped_external',
        observationId: 'obs-1',
        mappedServiceUs: 2_000_000,
        uncertaintyUs: 10_000
      }
    })
    const missing = evaluateCueTick({
      sequence: seq({ cues: [cue] }),
      serviceUs: 2_010_000,
      nowMs: 1,
      suspended: false,
      mappedUncertaintyByObservationId: {}
    })
    expect(missing.suspend).toBe(true)
    expect(missing.fires).toHaveLength(0)

    const uncertain = evaluateCueTick({
      sequence: seq({ cues: [cue] }),
      serviceUs: 2_010_000,
      nowMs: 1,
      suspended: false,
      mappedUncertaintyByObservationId: { 'obs-1': 200_000 }
    })
    expect(uncertain.suspend).toBe(true)
    expect(uncertain.skips[0]?.reason).toBe('mapped_uncertain')
  })

  it('does not fire while suspended', () => {
    const cue = makeSequenceCue({
      id: 'c1',
      commandId: 'live.take',
      idempotencyKey: 'k1',
      trigger: { kind: 'service_time', serviceUs: 1_000_000 },
      armState: 'armed',
      graceUs: 200_000
    })
    const result = evaluateCueTick({
      sequence: seq({ cues: [cue] }),
      serviceUs: 1_050_000,
      nowMs: 1,
      suspended: true
    })
    expect(result.fires).toHaveLength(0)
    expect(result.skips[0]?.reason).toBe('suspended')
  })
})

describe('migrateTimecodeCuesProfile', () => {
  it('preserves sequences but never restores armed state from disk', () => {
    const migrated = migrateTimecodeCuesProfile({
      version: 1,
      enabled: true,
      sequences: [
        {
          sequenceId: 's1',
          title: 'S',
          armed: true,
          armedServiceRunId: 'run-x',
          cues: [
            {
              id: 'c1',
              commandId: 'live.take',
              idempotencyKey: 'k',
              trigger: { kind: 'service_time', serviceUs: 100 },
              latePolicy: 'skip',
              seekPolicy: 'suppress_refire',
              lossPolicy: 'suspend_sequence',
              graceUs: 50
            }
          ]
        }
      ]
    })
    expect(migrated.enabled).toBe(true)
    expect(migrated.sequences).toHaveLength(1)
    expect(migrated.sequences[0]?.armed).toBe(false)
    expect(migrated.sequences[0]?.armedServiceRunId).toBeNull()
    expect(migrated.sequences[0]?.cues[0]?.armState).toBe('disarmed')
    expect(migrated.sequences[0]?.cues[0]?.latePolicy).toBe('skip')
  })

  it('drops invalid cues and returns empty for garbage', () => {
    expect(migrateTimecodeCuesProfile(null).sequences).toEqual([])
    const migrated = migrateTimecodeCuesProfile({
      sequences: [{ sequenceId: 's', cues: [{ id: 'bad' }] }]
    })
    expect(migrated.sequences[0]?.cues).toEqual([])
  })
})
