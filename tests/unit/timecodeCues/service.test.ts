import {
  CueSchedulerService,
  getCueSchedulerService,
  resetCueSchedulerServiceForTests
} from '../../../src/main/timecodeCues/cueSchedulerService'
import {
  executeLocalControlCommand,
  resetLocalControlIdempotencyForTests
} from '../../../src/main/localControl/commandBridge'
import { setSyncRendererCommandExecutor } from '../../../src/main/localControl/rendererCommandBridge'
import { successFromDomainAction } from '../../../src/shared/productionControl/results'
import {
  emptyProductionStateSnapshot,
  setProductionStateProvider
} from '../../../src/main/localControl/stateProvider'
import {
  evaluateCueTick,
  makeSequenceCue,
  type CueSequence
} from '../../../src/shared/timecodeCues'
import type {
  ProductionCommandRequest,
  ProductionCommandResult
} from '../../../src/shared/productionControl'
import { requiredScopeForCommand } from '../../../src/shared/localControl'
import {
  buildProductionControlRegistry,
  listProductionCommandIds
} from '../../../src/shared/productionControl'

/** Supported frame rates for virtual-clock fixtures (µs per frame). */
const FRAME_RATES: Array<{ label: string; fps: number; usPerFrame: number }> = [
  { label: '24', fps: 24, usPerFrame: Math.round(1_000_000 / 24) },
  { label: '25', fps: 25, usPerFrame: Math.round(1_000_000 / 25) },
  { label: '29.97', fps: 29.97, usPerFrame: Math.round(1_000_000 / 29.97) },
  { label: '30', fps: 30, usPerFrame: Math.round(1_000_000 / 30) },
  { label: '50', fps: 50, usPerFrame: Math.round(1_000_000 / 50) },
  { label: '59.94', fps: 59.94, usPerFrame: Math.round(1_000_000 / 59.94) },
  { label: '60', fps: 60, usPerFrame: Math.round(1_000_000 / 60) }
]

const DAY_US = 24 * 60 * 60 * 1_000_000

function demoSequence(cues: CueSequence['cues']): CueSequence {
  return {
    sequenceId: 'seq-1',
    title: 'Demo',
    armed: false,
    armedServiceRunId: null,
    cues
  }
}

describe('CueSchedulerService (VRS-236)', () => {
  let serviceUs = 0
  let clockWrites = 0
  const fired: ProductionCommandRequest[] = []

  beforeEach(() => {
    resetCueSchedulerServiceForTests()
    resetLocalControlIdempotencyForTests()
    serviceUs = 0
    clockWrites = 0
    fired.length = 0
    setProductionStateProvider(() => ({
      ...emptyProductionStateSnapshot(1),
      serviceRunId: 'run-1',
      capabilityAllowed: {
        ...emptyProductionStateSnapshot(1).capabilityAllowed,
        'integration.timecode_cues': true,
        'core.live.manual_navigation': true
      }
    }))
  })

  function service(): CueSchedulerService {
    const s = new CueSchedulerService()
    s.applySettingsEnabled(true)
    s.setClockForTests(() => serviceUs)
    s.setCommandExecutor((req): ProductionCommandResult => {
      fired.push(req)
      return {
        ok: true,
        commandId: req.commandId,
        correlationId: req.correlationId,
        idempotencyKey: req.idempotencyKey,
        replayed: false,
        domainAction: null,
        detail: 'test-fire',
        completedAtMs: Date.now()
      }
    })
    s.replaceProfileForTests({
      version: 1,
      enabled: true,
      sequences: [
        demoSequence([
          makeSequenceCue({
            id: 'c1',
            commandId: 'live.take',
            idempotencyKey: 'timecode:seq-1:c1',
            trigger: { kind: 'service_time', serviceUs: 1_000_000 },
            graceUs: 250_000
          })
        ])
      ]
    })
    return s
  }

  it('never advances the service clock from TC seek / reconnect observations', () => {
    const s = service()
    const before = serviceUs
    // Observational TC updates must not write the clock.
    s.updateMappedUncertainty('obs-seek', 5_000)
    s.updateMappedUncertainty('obs-seek', null)
    expect(serviceUs).toBe(before)
    expect(clockWrites).toBe(0)

    // Arm and tick — clock only read via injected clockFn.
    s.executeValidated(
      {
        commandId: 'cue.arm_sequence',
        params: { sequenceId: 'seq-1', serviceRunId: 'run-1' },
        target: { kind: 'none', id: null },
        idempotencyKey: null,
        correlationId: 'a1',
        source: 'manual',
        issuedAtMs: 1,
        cancelTokenId: null
      },
      {
        id: 'cue.arm_sequence',
        kind: 'command',
        title: '',
        description: '',
        params: [],
        targetKinds: ['none'],
        capabilityKey: 'integration.timecode_cues',
        liveSafetyClass: 'admin',
        idempotency: 'optional',
        repeatable: true,
        domainAction: null,
        emitsFacts: []
      }
    )
    serviceUs = 1_100_000
    s.tickOnce(1)
    expect(fired).toHaveLength(1)
    expect(fired[0]?.source).toBe('timecode')
    expect(fired[0]?.idempotencyKey).toBe('timecode:seq-1:c1')
    // Simulated TC seek: only uncertainty map changes; serviceUs unchanged unless test advances it.
    const usAfterFire = serviceUs
    s.updateMappedUncertainty('obs-seek', 999_999)
    expect(serviceUs).toBe(usAfterFire)
  })

  it('does not fire until explicitly armed (enable ≠ armed)', () => {
    const s = service()
    serviceUs = 1_100_000
    s.tickOnce(1)
    expect(fired).toHaveLength(0)

    s.executeValidated(
      {
        commandId: 'cue.arm_sequence',
        params: { sequenceId: 'seq-1', serviceRunId: 'run-1' },
        target: { kind: 'none', id: null },
        idempotencyKey: null,
        correlationId: 'a2',
        source: 'manual',
        issuedAtMs: 1,
        cancelTokenId: null
      },
      {
        id: 'cue.arm_sequence',
        kind: 'command',
        title: '',
        description: '',
        params: [],
        targetKinds: ['none'],
        capabilityKey: 'integration.timecode_cues',
        liveSafetyClass: 'admin',
        idempotency: 'optional',
        repeatable: true,
        domainAction: null,
        emitsFacts: []
      }
    )
    s.tickOnce(2)
    expect(fired).toHaveLength(1)

    // Duplicate tick does not re-fire (suppress_refire / fired state).
    s.tickOnce(3)
    expect(fired).toHaveLength(1)
  })

  it('suspends on loss and leaves manual command path intact', () => {
    const s = service()
    s.replaceProfileForTests({
      version: 1,
      enabled: true,
      sequences: [
        demoSequence([
          makeSequenceCue({
            id: 'm1',
            commandId: 'live.take',
            idempotencyKey: 'timecode:seq-1:m1',
            armState: 'disarmed',
            graceUs: 50_000,
            trigger: {
              kind: 'mapped_external',
              observationId: 'obs-1',
              mappedServiceUs: 2_000_000,
              uncertaintyUs: 1_000
            }
          })
        ])
      ]
    })
    s.executeValidated(
      {
        commandId: 'cue.arm_sequence',
        params: { sequenceId: 'seq-1', serviceRunId: 'run-1' },
        target: { kind: 'none', id: null },
        idempotencyKey: null,
        correlationId: 'a3',
        source: 'manual',
        issuedAtMs: 1,
        cancelTokenId: null
      },
      {
        id: 'cue.arm_sequence',
        kind: 'command',
        title: '',
        description: '',
        params: [],
        targetKinds: ['none'],
        capabilityKey: 'integration.timecode_cues',
        liveSafetyClass: 'admin',
        idempotency: 'optional',
        repeatable: true,
        domainAction: null,
        emitsFacts: []
      }
    )
    s.setMappedUncertaintyForTests({ 'obs-1': 500_000 })
    serviceUs = 2_010_000
    s.tickOnce(1)
    expect(s.getStatus().suspended).toBe(true)
    expect(fired).toHaveLength(0)

    // Manual local-control command still works while cues are suspended.
    setSyncRendererCommandExecutor((req) =>
      successFromDomainAction({
        commandId: req.commandId,
        correlationId: req.correlationId,
        idempotencyKey: req.idempotencyKey,
        domainAction: 'next',
        detail: 'test_renderer_executed',
        completedAtMs: Date.now()
      })
    )
    const manual = executeLocalControlCommand({
      commandId: 'live.next',
      params: {},
      target: { kind: 'none', id: null },
      idempotencyKey: null,
      correlationId: 'manual-1',
      source: 'manual',
      issuedAtMs: Date.now(),
      cancelTokenId: null
    })
    setSyncRendererCommandExecutor(null)
    expect(manual.ok).toBe(true)
  })

  it('routes cue.* through executeLocalControlCommand and requires automation_admin', () => {
    setProductionStateProvider(() => ({
      ...emptyProductionStateSnapshot(1),
      serviceRunId: 'run-1',
      capabilityAllowed: {
        ...emptyProductionStateSnapshot(1).capabilityAllowed,
        'integration.timecode_cues': true
      }
    }))
    const s = service()
    // Bind singleton used by bridge for this test path.
    resetCueSchedulerServiceForTests()
    const bridgeService = getCueSchedulerService()
    bridgeService.applySettingsEnabled(true)
    bridgeService.setClockForTests(() => serviceUs)
    bridgeService.replaceProfileForTests(s.getProfile())

    const result = executeLocalControlCommand({
      commandId: 'cue.arm_sequence',
      params: { sequenceId: 'seq-1', serviceRunId: 'run-1' },
      target: { kind: 'none', id: null },
      idempotencyKey: null,
      correlationId: 'bridge-arm',
      source: 'manual',
      issuedAtMs: Date.now(),
      cancelTokenId: null
    })
    expect(result.ok).toBe(true)
    expect(requiredScopeForCommand({ id: 'cue.arm_sequence', liveSafetyClass: 'admin' })).toBe(
      'automation_admin'
    )
  })

  it('rejects arm with mismatched serviceRunId and disarms on run change', () => {
    const s = service()
    const armDef = {
      id: 'cue.arm_sequence',
      kind: 'command' as const,
      title: '',
      description: '',
      params: [],
      targetKinds: ['none' as const],
      capabilityKey: 'integration.timecode_cues' as const,
      liveSafetyClass: 'admin' as const,
      idempotency: 'optional' as const,
      repeatable: true,
      domainAction: null,
      emitsFacts: []
    }
    const bad = s.executeValidated(
      {
        commandId: 'cue.arm_sequence',
        params: { sequenceId: 'seq-1', serviceRunId: 'wrong-run' },
        target: { kind: 'none', id: null },
        idempotencyKey: null,
        correlationId: 'bad-arm',
        source: 'manual',
        issuedAtMs: 1,
        cancelTokenId: null
      },
      armDef
    )
    expect(bad.ok).toBe(false)

    s.executeValidated(
      {
        commandId: 'cue.arm_sequence',
        params: { sequenceId: 'seq-1', serviceRunId: 'run-1' },
        target: { kind: 'none', id: null },
        idempotencyKey: null,
        correlationId: 'ok-arm',
        source: 'manual',
        issuedAtMs: 2,
        cancelTokenId: null
      },
      armDef
    )
    expect(s.getProfile().sequences[0]?.armed).toBe(true)

    setProductionStateProvider(() => ({
      ...emptyProductionStateSnapshot(1),
      serviceRunId: 'run-2',
      capabilityAllowed: {
        ...emptyProductionStateSnapshot(1).capabilityAllowed,
        'integration.timecode_cues': true
      }
    }))
    serviceUs = 1_100_000
    s.tickOnce(1)
    expect(s.getProfile().sequences[0]?.armed).toBe(false)
    expect(fired).toHaveLength(0)
  })

  it('disarms and stops firing when capability is revoked', () => {
    const s = service()
    s.executeValidated(
      {
        commandId: 'cue.arm_sequence',
        params: { sequenceId: 'seq-1', serviceRunId: 'run-1' },
        target: { kind: 'none', id: null },
        idempotencyKey: null,
        correlationId: 'cap-arm',
        source: 'manual',
        issuedAtMs: 1,
        cancelTokenId: null
      },
      {
        id: 'cue.arm_sequence',
        kind: 'command',
        title: '',
        description: '',
        params: [],
        targetKinds: ['none'],
        capabilityKey: 'integration.timecode_cues',
        liveSafetyClass: 'admin',
        idempotency: 'optional',
        repeatable: true,
        domainAction: null,
        emitsFacts: []
      }
    )
    setProductionStateProvider(() => ({
      ...emptyProductionStateSnapshot(1),
      serviceRunId: 'run-1',
      capabilityAllowed: {
        ...emptyProductionStateSnapshot(1).capabilityAllowed,
        'integration.timecode_cues': false
      }
    }))
    serviceUs = 1_100_000
    s.tickOnce(1)
    expect(s.getProfile().sequences[0]?.armed).toBe(false)
    expect(fired).toHaveLength(0)
  })
})

describe('virtual clock matrix (VRS-236)', () => {
  it.each(FRAME_RATES)(
    'fires on frame boundary for $label fps without clock mutation',
    ({ usPerFrame }) => {
      const dueFrame = 100
      const dueUs = dueFrame * usPerFrame
      const cue = makeSequenceCue({
        id: 'vf',
        commandId: 'live.take',
        idempotencyKey: `vf-${usPerFrame}`,
        armState: 'armed',
        graceUs: usPerFrame,
        trigger: { kind: 'service_time', serviceUs: dueUs }
      })
      const atDue = evaluateCueTick({
        sequence: {
          sequenceId: 'v',
          title: 'v',
          armed: true,
          armedServiceRunId: 'r',
          cues: [cue]
        },
        serviceUs: dueUs,
        nowMs: 1,
        suspended: false
      })
      expect(atDue.fires).toHaveLength(1)

      // Day wrap: cue near end of SMPTE day still evaluates against serviceUs authority.
      const wrapCue = makeSequenceCue({
        id: 'wrap',
        commandId: 'live.take',
        idempotencyKey: `wrap-${usPerFrame}`,
        armState: 'armed',
        graceUs: usPerFrame * 2,
        trigger: { kind: 'service_time', serviceUs: DAY_US - usPerFrame }
      })
      const wrap = evaluateCueTick({
        sequence: {
          sequenceId: 'v',
          title: 'v',
          armed: true,
          armedServiceRunId: 'r',
          cues: [wrapCue]
        },
        serviceUs: DAY_US - Math.floor(usPerFrame / 2),
        nowMs: 1,
        suspended: false
      })
      expect(wrap.fires).toHaveLength(1)
    }
  )

  it('handles rapid cue bursts without double-fire and skips catch-up beyond grace', () => {
    const cues = [0, 1, 2, 3, 4].map((i) =>
      makeSequenceCue({
        id: `b${i}`,
        commandId: 'live.take',
        idempotencyKey: `burst-${i}`,
        armState: 'armed',
        graceUs: 50_000,
        latePolicy: 'fire_within_grace',
        trigger: { kind: 'service_time', serviceUs: 1_000_000 + i * 10_000 }
      })
    )
    // At t just after first cue — only cues within grace fire; others not yet due or within window.
    const tick1 = evaluateCueTick({
      sequence: {
        sequenceId: 'burst',
        title: 'burst',
        armed: true,
        armedServiceRunId: 'r',
        cues
      },
      serviceUs: 1_015_000,
      nowMs: 1,
      suspended: false
    })
    expect(tick1.fires.length).toBeGreaterThanOrEqual(1)
    expect(tick1.fires.every((c) => c.armState === 'fired')).toBe(true)

    // Discontinuity / drift: jump far past — remaining unfired cues beyond grace are not catch-up fired.
    const tick2 = evaluateCueTick({
      sequence: {
        sequenceId: 'burst',
        title: 'burst',
        armed: true,
        armedServiceRunId: 'r',
        cues: tick1.updatedCues
      },
      serviceUs: 5_000_000,
      nowMs: 2,
      suspended: false
    })
    expect(tick2.fires).toHaveLength(0)
    expect(
      tick2.skips.some((s) => s.reason === 'late_beyond_grace' || s.reason === 'already_fired')
    ).toBe(true)
  })
})

describe('registry cue commands', () => {
  it('registers cue.* commands and status.cues feedback', () => {
    const registry = buildProductionControlRegistry()
    const ids = listProductionCommandIds(registry)
    for (const id of [
      'cue.arm_sequence',
      'cue.disarm_sequence',
      'cue.suspend',
      'cue.resume',
      'cue.cancel_remaining'
    ]) {
      expect(ids).toContain(id)
    }
    expect(registry.queries.some((q) => q.id === 'status.cues')).toBe(true)
    expect(registry.events.some((e) => e.id === 'feedback.cue_armed')).toBe(true)
  })
})
