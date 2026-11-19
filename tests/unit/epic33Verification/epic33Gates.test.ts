/**
 * VRS-326 — Epic 33 professional-outputs capability gate evaluator tests.
 *
 * Verifies:
 *   • Clean synthetic → all capabilities PASS; packaged OS + six-hour DEFER.
 *   • Packaged OS promotes DEFER→PASS only with checklist-all-true operator record.
 *   • Failing checklist → BLOCKED.
 *   • Fabricated packaged PASS refused.
 *   • corePresentation stays PASS when optional subsystem BLOCKED.
 *   • Virtual ≥6h clock + mapping discontinuity consistency (setServiceClockPerfNow).
 *   • Concurrent / fault stubs with budget checks.
 *   • Redaction: secrets stripped; audio/lyrics omitted by default.
 *   • Capability record mirrors on-disk policy.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  clearServiceClock,
  nowServiceUs,
  setServiceClockPerfNow,
  startServiceClock
} from '../../../src/db/serviceClock'
import {
  EPIC33_CAPABILITIES,
  EPIC33_CAPABILITY_RECORD,
  EPIC33_PACKAGED_OS_IDS,
  EPIC33_SIX_HOURS_US,
  countAudioPayloadKeys,
  countLyricsKeys,
  countUnredactedSecrets,
  evaluateEpic33Gates,
  platformRecordFromShape,
  redactDiagnosticsPayload,
  redactSecrets,
  simulateConcurrentSubsystems,
  simulateFaultRecovery,
  simulateVirtualLongClock,
  sixHourRecordFromShape,
  type Epic33CapabilityPolicy,
  type Epic33PackagedOsId,
  type Epic33PlatformRecord,
  type Epic33SixHourRecord,
  type Epic33Thresholds,
  type Epic33VerificationReport
} from '../../../tests/harnesses/epic33Verification'

const epic33PolicyPath = join(
  __dirname,
  '../../../scripts/epic33-verification/epic33-policy.v1.json'
)
const epic33ThresholdsPath = join(
  __dirname,
  '../../../scripts/epic33-verification/epic33-thresholds.v1.json'
)

function loadPolicy(): Epic33CapabilityPolicy {
  return JSON.parse(readFileSync(epic33PolicyPath, 'utf8')) as Epic33CapabilityPolicy
}

function loadThresholds(): Epic33Thresholds {
  return JSON.parse(readFileSync(epic33ThresholdsPath, 'utf8')) as Epic33Thresholds
}

function goodE2E(thresholds: Epic33Thresholds = loadThresholds()): Epic33VerificationReport['e2e'] {
  const concurrent = simulateConcurrentSubsystems(thresholds)
  const fault = simulateFaultRecovery(thresholds)
  const virtualClock = simulateVirtualLongClock()
  return {
    core: {
      audiencePayloadOk: true,
      blockingCore: false
    },
    stage: {
      routesSimulated: 4,
      maxPayloadBuildMs: 12,
      audienceIsolated: true
    },
    ndi: {
      framesAccepted: 3600,
      framesDropped: 0,
      intervalMsP95: 16.7,
      reconnectOk: true,
      honestUnavailable: false
    },
    audio: {
      routingActive: true,
      deviceLossSilenceRatio: 1,
      clickIsolatedFromMain: true
    },
    recording: {
      storageWritable: true,
      policyHonored: true,
      secretsInReport: 0
    },
    timecode: {
      locked: true,
      mappingConsistentAfterAdvance: virtualClock.mappingConsistent
    },
    concurrent,
    fault,
    virtualClock,
    privacy: {
      secretsInReport: 0,
      audioPayloadsInReport: 0,
      lyricsInReport: 0
    }
  }
}

function baseReport(overrides: Partial<Epic33VerificationReport> = {}): Epic33VerificationReport {
  return {
    version: 1,
    sourceTicket: 'VRS-326',
    evidenceDesignation: 'synthetic-regression-only',
    generatedAt: '2026-09-05T00:00:00.000Z',
    configuration: {
      platform: 'linux',
      fixturePath: 'synthetic-epic33.v1',
      epicId: 'epic-33'
    },
    e2e: goodE2E(),
    packaged: { windows: null, macos: null, linux: null },
    sustainedSixHour: null,
    ...overrides
  }
}

describe('evaluateEpic33Gates (VRS-326)', () => {
  it('PASSes every capability on clean synthetic evidence; DEFERs packaged OS + six-hour', () => {
    const evaluation = evaluateEpic33Gates({
      report: baseReport(),
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })

    const byId = Object.fromEntries(
      evaluation.capabilities.map((row) => [row.capability, row.decision])
    )
    for (const capability of EPIC33_CAPABILITIES) {
      expect(byId[capability]).toBe('PASS')
    }

    const procedural = Object.fromEntries(
      evaluation.proceduralGates.map((row) => [row.id, row.decision])
    )
    expect(procedural['packaged.windows']).toBe('DEFER')
    expect(procedural['packaged.macos']).toBe('DEFER')
    expect(procedural['packaged.linux']).toBe('DEFER')
    expect(procedural.sustainedSixHour).toBe('DEFER')

    expect(evaluation.exitNonZero).toBe(false)
    expect(evaluation.failClosed.corePresentationUsable).toBe(true)
  })

  it('promotes packaged OS DEFER→PASS only when operator record has all checklist items true', () => {
    const shape = {
      schemaVersion: 1 as const,
      os: 'linux' as const,
      recordedAt: '2026-09-05T12:00:00.000Z',
      operator: 'operator-handle',
      buildVersion: '1.0.0',
      runtime: 'electron-30',
      checklist: {
        audienceCoreUsable: true,
        stageRoutesRecover: true,
        ndiSendOrHonestUnavailable: true,
        audioRoutingOrHonestUnavailable: true,
        recordingPolicyHonored: true,
        timecodeMappingConsistent: true
      },
      notes: 'checklist walked on packaged AppImage'
    }
    const linuxRecord = platformRecordFromShape(shape, 'linux')
    expect(linuxRecord?.checklistPass).toBe(true)

    const evaluation = evaluateEpic33Gates({
      report: baseReport({
        packaged: { windows: null, macos: null, linux: linuxRecord }
      }),
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    const packaged = Object.fromEntries(
      evaluation.proceduralGates
        .filter((row) => row.id.startsWith('packaged.'))
        .map((row) => [row.id, row.decision])
    )
    expect(packaged['packaged.linux']).toBe('PASS')
    expect(packaged['packaged.windows']).toBe('DEFER')
    expect(packaged['packaged.macos']).toBe('DEFER')
    expect(evaluation.exitNonZero).toBe(false)
    expect(evaluation.packaged.linux).toEqual(linuxRecord)
  })

  it('BLOCKS packaged OS when the operator record fails the checklist', () => {
    const failingRecord: Epic33PlatformRecord = {
      os: 'macos',
      recordedAt: '2026-09-05T12:00:00.000Z',
      operator: 'operator-handle',
      buildVersion: '1.0.0',
      runtime: 'electron-30',
      checklistPass: false,
      notes: 'stage routes did not recover'
    }
    const evaluation = evaluateEpic33Gates({
      report: baseReport({
        packaged: { windows: null, macos: failingRecord, linux: null }
      }),
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    const macos = evaluation.proceduralGates.find((row) => row.id === 'packaged.macos')
    expect(macos?.decision).toBe('BLOCKED')
    expect(evaluation.exitNonZero).toBe(true)
    expect(evaluation.exitReasons.some((r) => r.includes('macos'))).toBe(true)
  })

  it('refuses fabricated packaged PASS (packaged-evaluation without operator records)', () => {
    const evaluation = evaluateEpic33Gates({
      report: baseReport({ evidenceDesignation: 'packaged-evaluation' }),
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    expect(evaluation.exitNonZero).toBe(true)
    expect(
      evaluation.exitReasons.some((r) => r.toLowerCase().includes('fabricated packaged'))
    ).toBe(true)
    const packaged = evaluation.proceduralGates.filter((row) => row.id.startsWith('packaged.'))
    for (const row of packaged) {
      expect(row.decision).toBe('DEFER')
    }
  })

  it('keeps corePresentation PASS when an optional subsystem is BLOCKED', () => {
    const e2e = goodE2E()
    e2e.ndi = {
      framesAccepted: 0,
      framesDropped: 0,
      intervalMsP95: 0,
      reconnectOk: false,
      honestUnavailable: true
    }
    const evaluation = evaluateEpic33Gates({
      report: baseReport({ e2e }),
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    const byId = Object.fromEntries(
      evaluation.capabilities.map((row) => [row.capability, row.decision])
    )
    expect(byId.ndi).toBe('BLOCKED')
    expect(byId.corePresentation).toBe('PASS')
    expect(evaluation.failClosed.corePresentationUsable).toBe(true)
    expect(evaluation.failClosed.optionalSubsystemBlocked).toBe(true)
    expect(evaluation.exitNonZero).toBe(false)
  })

  it('promotes sustainedSixHour DEFER→PASS when six-hour record checklist is all true', () => {
    const shape = {
      schemaVersion: 1 as const,
      recordedAt: '2026-09-05T18:00:00.000Z',
      operator: 'operator-handle',
      buildVersion: '1.0.0',
      runtime: 'electron-30',
      platform: 'linux',
      checklist: {
        virtualOrWallSixHourCompleted: true,
        coreRemainedUsable: true,
        mappingConsistentAfterAdvance: true,
        budgetsWithinThresholds: true
      },
      notes: 'operator-attested wall soak'
    }
    const sixHour = sixHourRecordFromShape(shape)
    expect(sixHour?.checklistPass).toBe(true)

    const evaluation = evaluateEpic33Gates({
      report: baseReport({ sustainedSixHour: sixHour }),
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    const six = evaluation.proceduralGates.find((row) => row.id === 'sustainedSixHour')
    expect(six?.decision).toBe('PASS')
    expect(evaluation.exitNonZero).toBe(false)
    expect(evaluation.sustainedSixHour).toEqual(sixHour)
  })

  it('BLOCKS sustainedSixHour when the six-hour record fails the checklist', () => {
    const failing: Epic33SixHourRecord = {
      recordedAt: '2026-09-05T18:00:00.000Z',
      operator: 'operator-handle',
      buildVersion: '1.0.0',
      runtime: 'electron-30',
      platform: 'linux',
      checklistPass: false,
      notes: 'budgets exceeded mid-soak'
    }
    const evaluation = evaluateEpic33Gates({
      report: baseReport({ sustainedSixHour: failing }),
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    const six = evaluation.proceduralGates.find((row) => row.id === 'sustainedSixHour')
    expect(six?.decision).toBe('BLOCKED')
    expect(evaluation.exitNonZero).toBe(true)
    expect(evaluation.exitReasons.some((r) => r.toLowerCase().includes('six-hour'))).toBe(true)
  })

  it('refuses reports that embed secrets, audio, or lyrics payloads', () => {
    const e2e = goodE2E()
    e2e.privacy = {
      secretsInReport: 2,
      audioPayloadsInReport: 1,
      lyricsInReport: 1
    }
    const evaluation = evaluateEpic33Gates({
      report: baseReport({ e2e }),
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    expect(evaluation.exitNonZero).toBe(true)
    expect(evaluation.exitReasons.some((r) => r.includes('secrets'))).toBe(true)
    expect(evaluation.exitReasons.some((r) => r.includes('audio payloads'))).toBe(true)
    expect(evaluation.exitReasons.some((r) => r.includes('lyrics'))).toBe(true)
  })

  it('capability record mirrors the on-disk policy', () => {
    const policy = loadPolicy()
    const record = EPIC33_CAPABILITY_RECORD

    expect(record.policyVersion).toBe(policy.policyVersion)
    expect(record.evidenceDesignation).toBe(policy.evidenceDesignation)
    expect(record.sourceTicket).toBe(policy.sourceTicket)
    expect(record.requirePackagedRecordForPromotion).toBe(
      policy.vrs326.requirePackagedRecordForPromotion
    )
    expect(record.forbidFabricatedPackagedPass).toBe(policy.vrs326.forbidFabricatedPackagedPass)

    for (const capability of EPIC33_CAPABILITIES) {
      expect(record.capabilities[capability].decision).toBe(
        policy.capabilities[capability].decision
      )
      expect(record.capabilities[capability].safeDefault).toBe(
        policy.capabilities[capability].safeDefault
      )
    }
    for (const os of EPIC33_PACKAGED_OS_IDS) {
      const gateId = `packaged.${os}` as const
      expect(record.packaged[os as Epic33PackagedOsId].decision).toBe(
        policy.proceduralGates[gateId].decision
      )
      expect(record.packaged[os as Epic33PackagedOsId].operatorRecordable).toBe(
        policy.proceduralGates[gateId].operatorRecordable === true
      )
    }
    expect(record.proceduralGates.sustainedSixHour.decision).toBe(
      policy.proceduralGates.sustainedSixHour.decision
    )
  })
})

describe('virtual long clock + mapping discontinuity (VRS-174)', () => {
  afterEach(() => {
    clearServiceClock()
    setServiceClockPerfNow(null)
  })

  it('advances ≥6h via setServiceClockPerfNow and keeps mapping discontinuity consistent', () => {
    let perf = 0
    setServiceClockPerfNow(() => perf)
    startServiceClock('epic33-clock', 0)

    perf = 6 * 60 * 60 * 1000
    const advancedUs = nowServiceUs()
    expect(advancedUs).toBe(EPIC33_SIX_HOURS_US)

    const virtual = simulateVirtualLongClock({ advancedUs: advancedUs ?? EPIC33_SIX_HOURS_US })
    expect(virtual.advancedUs).toBeGreaterThanOrEqual(EPIC33_SIX_HOURS_US)
    expect(virtual.mappingConsistent).toBe(true)
    expect(virtual.discontinuityHandled).toBe(true)

    const e2e = goodE2E()
    e2e.virtualClock = virtual
    e2e.timecode.mappingConsistentAfterAdvance = virtual.mappingConsistent

    const evaluation = evaluateEpic33Gates({
      report: baseReport({ e2e }),
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    expect(evaluation.capabilities.find((r) => r.capability === 'timecode')?.decision).toBe('PASS')
    expect(evaluation.exitReasons.some((r) => r.includes('virtualClock'))).toBe(false)
  })
})

describe('concurrent / fault simulation stubs', () => {
  it('concurrent stub meets budget floors', () => {
    const thresholds = loadThresholds()
    const concurrent = simulateConcurrentSubsystems(thresholds)
    expect(concurrent.subsystemsActive).toBeGreaterThanOrEqual(
      thresholds.concurrent.minSubsystemsActive
    )
    expect(concurrent.maxStagePayloadBuildMs).toBeLessThanOrEqual(
      thresholds.concurrent.maxStagePayloadBuildMs
    )
    expect(concurrent.withinBudgets).toBe(true)
    expect(concurrent.audienceUnblocked).toBe(true)

    const e2e = goodE2E(thresholds)
    e2e.concurrent = concurrent
    const evaluation = evaluateEpic33Gates({
      report: baseReport({ e2e }),
      policy: loadPolicy(),
      thresholds
    })
    expect(
      evaluation.capabilities.find((r) => r.capability === 'concurrentSubsystems')?.decision
    ).toBe('PASS')
  })

  it('fault stub recovers within ratio and keeps core usable', () => {
    const thresholds = loadThresholds()
    const fault = simulateFaultRecovery(thresholds)
    expect(fault.recoveredRatio).toBeGreaterThanOrEqual(thresholds.fault.minRecoveredRatio)
    expect(fault.coreRemainedUsable).toBe(true)

    const e2e = goodE2E(thresholds)
    e2e.fault = fault
    const evaluation = evaluateEpic33Gates({
      report: baseReport({ e2e }),
      policy: loadPolicy(),
      thresholds
    })
    expect(evaluation.capabilities.find((r) => r.capability === 'faultRecovery')?.decision).toBe(
      'PASS'
    )
  })

  it('BLOCKs concurrent when budgets are exceeded', () => {
    const e2e = goodE2E()
    e2e.concurrent = {
      subsystemsActive: 5,
      maxStagePayloadBuildMs: 500,
      audienceUnblocked: true,
      withinBudgets: false
    }
    const evaluation = evaluateEpic33Gates({
      report: baseReport({ e2e }),
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    expect(
      evaluation.capabilities.find((r) => r.capability === 'concurrentSubsystems')?.decision
    ).toBe('BLOCKED')
    expect(evaluation.exitNonZero).toBe(true)
  })
})

describe('diagnostics redaction helpers', () => {
  it('strips secrets and omits audio/lyrics by default', () => {
    const raw = {
      status: 'ok',
      apiKey: 'super-secret',
      password: 'hunter2',
      nested: { authToken: 'abc', detail: 'fine' },
      recordedAudio: new Array(8).fill(0.1),
      audioBuffer: { pcm: [1, 2, 3] },
      lyrics: 'Amazing grace',
      lyricText: 'verse one'
    }

    const secretsOnly = redactSecrets(raw) as Record<string, unknown>
    expect(secretsOnly.apiKey).toBe('[REDACTED]')
    expect(secretsOnly.password).toBe('[REDACTED]')
    expect((secretsOnly.nested as Record<string, unknown>).authToken).toBe('[REDACTED]')
    expect((secretsOnly.nested as Record<string, unknown>).detail).toBe('fine')

    const redacted = redactDiagnosticsPayload(raw) as Record<string, unknown>
    expect(redacted.apiKey).toBe('[REDACTED]')
    expect(redacted.password).toBe('[REDACTED]')
    expect(redacted.recordedAudio).toBeUndefined()
    expect(redacted.audioBuffer).toBeUndefined()
    expect(redacted.lyrics).toBeUndefined()
    expect(redacted.lyricText).toBeUndefined()
    expect(redacted.status).toBe('ok')
    expect(countUnredactedSecrets(redacted)).toBe(0)
    expect(countAudioPayloadKeys(redacted)).toBe(0)
    expect(countLyricsKeys(redacted)).toBe(0)
  })

  it('can retain audio/lyrics when explicitly requested', () => {
    const raw = { lyrics: 'keep me', recordedAudio: [1], token: 'x' }
    const redacted = redactDiagnosticsPayload(raw, {
      includeAudio: true,
      includeLyrics: true
    }) as Record<string, unknown>
    expect(redacted.lyrics).toBe('keep me')
    expect(redacted.recordedAudio).toEqual([1])
    expect(redacted.token).toBe('[REDACTED]')
  })
})

describe('platformRecordFromShape (packaged-OS honesty)', () => {
  const valid = {
    schemaVersion: 1 as const,
    os: 'linux' as const,
    recordedAt: '2026-09-05T12:00:00.000Z',
    operator: 'op',
    buildVersion: '1.0.0',
    runtime: 'electron-30',
    checklist: {
      audienceCoreUsable: true,
      stageRoutesRecover: true,
      ndiSendOrHonestUnavailable: true,
      audioRoutingOrHonestUnavailable: true,
      recordingPolicyHonored: true,
      timecodeMappingConsistent: true
    },
    notes: 'ok'
  }

  it('accepts strict boolean true checklist and sets checklistPass', () => {
    const record = platformRecordFromShape(valid, 'linux')
    expect(record?.checklistPass).toBe(true)
    expect(record?.os).toBe('linux')
  })

  it('rejects truthy non-boolean checklist values (no false PASS)', () => {
    const forged = {
      ...valid,
      checklist: {
        ...valid.checklist,
        audienceCoreUsable: 'true' as unknown as boolean
      }
    }
    expect(platformRecordFromShape(forged, 'linux')).toBeNull()
  })

  it('rejects os mismatch against the filename slot', () => {
    expect(platformRecordFromShape(valid, 'windows')).toBeNull()
  })
})

describe('sixHourRecordFromShape (sustained-soak honesty)', () => {
  const valid = {
    schemaVersion: 1 as const,
    recordedAt: '2026-09-05T18:00:00.000Z',
    operator: 'op',
    buildVersion: '1.0.0',
    runtime: 'electron-30',
    platform: 'linux',
    checklist: {
      virtualOrWallSixHourCompleted: true,
      coreRemainedUsable: true,
      mappingConsistentAfterAdvance: true,
      budgetsWithinThresholds: true
    },
    notes: 'ok'
  }

  it('accepts all-true checklist and sets checklistPass', () => {
    const record = sixHourRecordFromShape(valid)
    expect(record?.checklistPass).toBe(true)
    expect(record?.platform).toBe('linux')
  })

  it('rejects truthy non-boolean checklist values (no false PASS)', () => {
    const forged = {
      ...valid,
      checklist: {
        ...valid.checklist,
        coreRemainedUsable: 'true' as unknown as boolean
      }
    }
    expect(sixHourRecordFromShape(forged)).toBeNull()
  })

  it('rejects missing checklist fields', () => {
    const incomplete = {
      ...valid,
      checklist: {
        virtualOrWallSixHourCompleted: true,
        coreRemainedUsable: true
      }
    }
    expect(sixHourRecordFromShape(incomplete)).toBeNull()
  })
})
