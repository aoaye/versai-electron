import {
  getLightingControlService,
  LightingControlService,
  resetLightingControlServiceForTests
} from '../../../src/main/lightingControl/lightingControlService'
import { FakeLightingAdapter } from '../../../src/main/lightingControl/adapters'
import {
  emptyProductionStateSnapshot,
  setProductionStateProvider
} from '../../../src/main/localControl/stateProvider'
import {
  executeLocalControlCommand,
  executeLocalControlQuery,
  resetLocalControlIdempotencyForTests
} from '../../../src/main/localControl/commandBridge'
import { requiredScopeForCommand } from '../../../src/shared/localControl'
import type {
  ProductionCommandDefinition,
  ProductionCommandRequest
} from '../../../src/shared/productionControl'

const applyDef: ProductionCommandDefinition = {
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
}

const armDef: ProductionCommandDefinition = {
  id: 'lighting.arm',
  kind: 'command',
  title: '',
  description: '',
  params: [],
  targetKinds: ['none'],
  capabilityKey: 'integration.lighting',
  liveSafetyClass: 'admin',
  idempotency: 'optional',
  repeatable: true,
  domainAction: null,
  emitsFacts: []
}

const disarmDef: ProductionCommandDefinition = {
  ...armDef,
  id: 'lighting.disarm'
}

const testDef: ProductionCommandDefinition = {
  ...armDef,
  id: 'lighting.test'
}

function req(
  commandId: string,
  params: Record<string, unknown> = {},
  correlationId = 'c'
): ProductionCommandRequest {
  return {
    commandId,
    params,
    target: { kind: 'none', id: null },
    idempotencyKey: null,
    correlationId,
    source: 'manual',
    issuedAtMs: Date.now(),
    cancelTokenId: null
  }
}

describe('LightingControlService (VRS-235)', () => {
  const artnet = new FakeLightingAdapter('artnet')
  const sacn = new FakeLightingAdapter('sacn')

  beforeEach(() => {
    resetLightingControlServiceForTests()
    resetLocalControlIdempotencyForTests()
    artnet.frames.length = 0
    artnet.failNext = false
    artnet.crashed = false
    setProductionStateProvider(() => emptyProductionStateSnapshot(1))
    jest.useRealTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  function service(): LightingControlService {
    const s = new LightingControlService({
      artnet,
      sacn,
      dmx: {
        protocol: 'dmx',
        start: async () => undefined,
        stop: async () => undefined,
        send: async () => ({
          ok: false,
          code: 'dmx_unsupported',
          message: 'Direct DMX is not production-validated'
        })
      }
    })
    s.applySettingsEnabled(true)
    s.replaceProfileForTests({
      version: 1,
      enabled: true,
      armed: false,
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
          label: 'A'
        }
      ],
      looks: [
        {
          lookId: 'look-1',
          title: 'Red',
          patches: [{ endpointId: 'e1', channels: { '1': 255 }, fadeMs: 0 }]
        }
      ]
    })
    return s
  }

  it('blocks apply while disarmed and allows after arm', async () => {
    const s = service()
    const blocked = s.executeValidated(
      req('lighting.apply_look', { lookId: 'look-1' }, 'c1'),
      applyDef
    )
    expect(blocked.ok).toBe(false)

    s.executeValidated(req('lighting.arm', {}, 'c2'), armDef)
    const ok = s.executeValidated(req('lighting.apply_look', { lookId: 'look-1' }, 'c3'), applyDef)
    expect(ok.ok).toBe(true)
    await new Promise((r) => setTimeout(r, 10))
    expect(artnet.frames.length).toBeGreaterThan(0)
  })

  it('blocks Live test unless armed and requires confirmation', async () => {
    const s = service()
    setProductionStateProvider(() => ({
      ...emptyProductionStateSnapshot(1),
      outputMode: 'live'
    }))
    await expect(
      s.startTest({ lookId: 'look-1', confirmed: true, durationMs: 1000, nowMs: 10 })
    ).rejects.toThrow(/Live/)
    await expect(
      s.startTest({ lookId: 'look-1', confirmed: false, durationMs: 1000, nowMs: 10 })
    ).rejects.toThrow(/confirm/)
  })

  it('preview does not send UDP and adapter failure does not throw to caller', async () => {
    const s = service()
    const preview = s.previewLook('look-1')
    expect(preview.ok).toBe(true)
    expect(artnet.frames).toHaveLength(0)

    s.executeValidated(req('lighting.arm', {}, 'a'), armDef)
    artnet.failNext = true
    const result = s.executeValidated(
      req('lighting.apply_look', { lookId: 'look-1' }, 'b'),
      applyDef
    )
    expect(result.ok).toBe(true)
    await new Promise((r) => setTimeout(r, 10))
    expect(s.getStatus().lastError).toBeTruthy()
  })

  it('command bridge routes lighting.arm', () => {
    resetLightingControlServiceForTests()
    setProductionStateProvider(() => ({
      ...emptyProductionStateSnapshot(1),
      capabilityAllowed: {
        ...emptyProductionStateSnapshot(1).capabilityAllowed,
        'integration.lighting': true
      }
    }))
    const live = getLightingControlService()
    live.applySettingsEnabled(true)
    live.replaceProfileForTests({
      version: 1,
      enabled: true,
      armed: false,
      failSafe: 'release',
      maxHz: 40,
      endpoints: [],
      looks: []
    })
    const result = executeLocalControlCommand(req('lighting.arm', {}, 'bridge-1'))
    expect(result.ok).toBe(true)
    expect(live.getProfile().armed).toBe(true)
  })

  it('fails lighting.test synchronously when Live and disarmed', () => {
    const s = service()
    setProductionStateProvider(() => ({
      ...emptyProductionStateSnapshot(1),
      outputMode: 'live'
    }))
    const result = s.executeValidated(
      req('lighting.test', { lookId: 'look-1', confirmed: true }, 't1'),
      testDef
    )
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.message).toMatch(/Live/)
  })

  it('rejects arm while disabled and clears arm on disable', async () => {
    const s = service()
    s.applySettingsEnabled(false)
    const blocked = s.executeValidated(req('lighting.arm', {}, 'arm-off'), armDef)
    expect(blocked.ok).toBe(false)

    s.applySettingsEnabled(true)
    s.executeValidated(req('lighting.arm', {}, 'arm-on'), armDef)
    expect(s.getProfile().armed).toBe(true)
    await s.setProfileEnabled(false)
    expect(s.getProfile().armed).toBe(false)
  })

  it('denies non-loopback UDP while production unclaimed', () => {
    const s = service()
    s.replaceProfileForTests({
      ...s.getProfile(),
      endpoints: [
        {
          endpointId: 'e1',
          protocol: 'artnet',
          universe: 0,
          host: '192.168.1.50',
          port: 6454,
          priority: 100,
          interfaceId: null,
          label: 'LAN'
        }
      ]
    })
    s.executeValidated(req('lighting.arm', {}, 'arm'), armDef)
    const result = s.executeValidated(
      req('lighting.apply_look', { lookId: 'look-1' }, 'send'),
      applyDef
    )
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.message).toMatch(/not claimed|loopback/i)
  })

  it('rate coalesce schedules a flush and drops pending frames after disarm', async () => {
    jest.useFakeTimers()
    jest.setSystemTime(1_000)
    const s = service()
    s.replaceProfileForTests({ ...s.getProfile(), failSafe: 'hold' })
    s.executeValidated(req('lighting.arm', {}, 'arm'), armDef)
    s.executeValidated(req('lighting.apply_look', { lookId: 'look-1' }, 'a1'), applyDef)
    await Promise.resolve()
    const afterFirst = artnet.frames.length
    expect(afterFirst).toBeGreaterThan(0)

    jest.setSystemTime(1_005)
    s.executeValidated(req('lighting.apply_look', { lookId: 'look-1' }, 'a2'), applyDef)
    expect(artnet.frames.length).toBe(afterFirst)

    s.executeValidated(req('lighting.disarm', {}, 'disarm'), disarmDef)
    jest.advanceTimersByTime(50)
    await Promise.resolve()
    expect(artnet.frames.length).toBe(afterFirst)
  })

  it('rate coalesce flushes the final buffer while still armed', async () => {
    jest.useFakeTimers()
    jest.setSystemTime(2_000)
    const s = service()
    s.executeValidated(req('lighting.arm', {}, 'arm'), armDef)
    s.executeValidated(req('lighting.apply_look', { lookId: 'look-1' }, 'a1'), applyDef)
    await Promise.resolve()
    const afterFirst = artnet.frames.length

    jest.setSystemTime(2_005)
    s.executeValidated(req('lighting.apply_look', { lookId: 'look-1' }, 'a2'), applyDef)
    expect(artnet.frames.length).toBe(afterFirst)

    jest.advanceTimersByTime(30)
    await Promise.resolve()
    expect(artnet.frames.length).toBeGreaterThan(afterFirst)
  })

  it('exposes live lighting feedback on status.lighting query', () => {
    resetLightingControlServiceForTests()
    setProductionStateProvider(() => ({
      ...emptyProductionStateSnapshot(1),
      capabilityAllowed: {
        ...emptyProductionStateSnapshot(1).capabilityAllowed,
        'integration.lighting': true
      }
    }))
    const live = getLightingControlService()
    live.applySettingsEnabled(true)
    live.replaceProfileForTests({
      version: 1,
      enabled: true,
      armed: true,
      failSafe: 'release',
      maxHz: 40,
      endpoints: [],
      looks: []
    })
    const q = executeLocalControlQuery('status.lighting')
    expect(q.ok).toBe(true)
    if (q.ok) {
      expect(q.values['feedback.lighting_armed']).toBe(true)
      expect(q.values['feedback.lighting_phase']).toBe('armed')
    }
  })

  it('maps lighting.* commands to automation_admin scope', () => {
    expect(requiredScopeForCommand(applyDef)).toBe('automation_admin')
    expect(requiredScopeForCommand(testDef)).toBe('automation_admin')
  })
})
