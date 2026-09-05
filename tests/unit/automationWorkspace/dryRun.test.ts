import {
  getLightingControlService,
  LightingControlService,
  resetLightingControlServiceForTests
} from '../../../src/main/lightingControl/lightingControlService'
import { FakeLightingAdapter } from '../../../src/main/lightingControl/adapters'
import {
  executeLocalControlCommand,
  resetLocalControlIdempotencyForTests
} from '../../../src/main/localControl/commandBridge'
import {
  emptyProductionStateSnapshot,
  setProductionStateProvider
} from '../../../src/main/localControl/stateProvider'
import {
  CueSchedulerService,
  resetCueSchedulerServiceForTests
} from '../../../src/main/timecodeCues/cueSchedulerService'
import { drySimulateCueTick } from '../../../src/shared/automationWorkspace'
import { makeSequenceCue } from '../../../src/shared/timecodeCues'
import type {
  ProductionCommandRequest,
  ProductionCommandResult
} from '../../../src/shared/productionControl'

function req(
  commandId: string,
  params: Record<string, unknown> = {},
  correlationId = 'dry'
): ProductionCommandRequest {
  return {
    commandId,
    params,
    target: { kind: 'none', id: null },
    idempotencyKey: null,
    correlationId,
    source: 'automation',
    issuedAtMs: Date.now(),
    cancelTokenId: null
  }
}

describe('automation workspace dry-run (VRS-237)', () => {
  beforeEach(() => {
    resetLightingControlServiceForTests()
    resetCueSchedulerServiceForTests()
    resetLocalControlIdempotencyForTests()
    setProductionStateProvider(() => ({
      ...emptyProductionStateSnapshot(1),
      capabilityAllowed: {
        ...emptyProductionStateSnapshot(1).capabilityAllowed,
        'integration.lighting': true,
        'integration.timecode_cues': true,
        'core.live.manual_navigation': true
      }
    }))
  })

  it('dry-run validates without calling lighting executeValidated (no adapter frames)', () => {
    const live = getLightingControlService()
    live.applySettingsEnabled(true)
    live.replaceProfileForTests({
      version: 1,
      enabled: true,
      armed: true,
      failSafe: 'release',
      maxHz: 40,
      endpoints: [
        {
          endpointId: 'e1',
          protocol: 'artnet',
          universe: 0,
          host: '127.0.0.1',
          port: 6454,
          priority: 100,
          interfaceId: null,
          label: null
        }
      ],
      looks: [
        {
          lookId: 'look-1',
          title: 'R',
          patches: [{ endpointId: 'e1', channels: { '1': 10 }, fadeMs: 0 }]
        }
      ]
    })

    const spy = jest.spyOn(live, 'executeValidated')
    const result = executeLocalControlCommand(req('lighting.apply_look', { lookId: 'look-1' }), {
      mode: 'dry_run'
    })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.detail).toBe('dry_run_would_execute')
    expect(spy).not.toHaveBeenCalled()
    spy.mockRestore()
  })

  it('cue dry simulation reports fires without invoking live executor', () => {
    const fired: ProductionCommandRequest[] = []
    const s = new CueSchedulerService()
    s.setCommandExecutor((r): ProductionCommandResult => {
      fired.push(r)
      return {
        ok: true,
        commandId: r.commandId,
        correlationId: r.correlationId,
        idempotencyKey: r.idempotencyKey,
        replayed: false,
        domainAction: null,
        detail: 'should-not-run',
        completedAtMs: Date.now()
      }
    })

    const sequence = {
      sequenceId: 'seq-1',
      title: 'Demo',
      armed: true,
      armedServiceRunId: 'run-1',
      cues: [
        makeSequenceCue({
          id: 'c1',
          commandId: 'live.take',
          idempotencyKey: 'k1',
          armState: 'armed',
          trigger: { kind: 'service_time', serviceUs: 1_000_000 },
          graceUs: 250_000
        })
      ]
    }

    const report = drySimulateCueTick({
      sequence,
      serviceUs: 1_000_000,
      nowMs: 1
    })
    expect(report.mode).toBe('dry_run')
    expect(report.fires).toHaveLength(1)
    expect(report.wouldExecute[0]?.cueId).toBe('c1')
    expect(fired).toHaveLength(0)
  })

  it('virtual-clock style adapter crash is contained (FakeLightingAdapter)', async () => {
    const artnet = new FakeLightingAdapter('artnet')
    artnet.crashed = true
    const s = new LightingControlService({
      artnet,
      sacn: new FakeLightingAdapter('sacn'),
      dmx: {
        protocol: 'dmx',
        start: async () => undefined,
        stop: async () => undefined,
        send: async () => ({ ok: false, code: 'dmx_unsupported', message: 'n/a' })
      }
    })
    s.applySettingsEnabled(true)
    s.replaceProfileForTests({
      version: 1,
      enabled: true,
      armed: true,
      failSafe: 'release',
      maxHz: 40,
      endpoints: [
        {
          endpointId: 'e1',
          protocol: 'artnet',
          universe: 0,
          host: '127.0.0.1',
          port: 6454,
          priority: 100,
          interfaceId: null,
          label: null
        }
      ],
      looks: [
        {
          lookId: 'look-1',
          title: 'R',
          patches: [{ endpointId: 'e1', channels: { '1': 1 }, fadeMs: 0 }]
        }
      ]
    })
    // Crash must not throw into the caller — degrade instead.
    expect(() =>
      s.executeValidated(req('lighting.apply_look', { lookId: 'look-1' }), {
        id: 'lighting.apply_look',
        kind: 'command',
        title: '',
        description: '',
        params: [],
        targetKinds: ['none'],
        capabilityKey: 'integration.lighting',
        liveSafetyClass: 'armed_only',
        idempotency: 'optional',
        repeatable: true,
        domainAction: null,
        emitsFacts: []
      })
    ).not.toThrow()
    await new Promise((r) => setTimeout(r, 20))
    expect(s.getStatus().phase === 'failed' || s.getStatus().lastError != null).toBe(true)
  })
})
