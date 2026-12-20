import { rememberBrowserStage } from '../../../src/main/localControl/browserStage'
import type { StagePayload } from '../../../src/shared/types'
import { waitMessage } from './waitMessage'
import { createServer } from 'http'
import WebSocket from 'ws'
import {
  BoundedOutboundQueue,
  LOCAL_CONTROL_FULL_CONTROL_SCOPES,
  LOCAL_CONTROL_READ_ONLY_SCOPES,
  SlidingWindowRateLimiter,
  assertNoForbiddenKeys,
  defaultLocalControlSettings,
  localControlBindHost,
  mergeLocalControlSettings,
  negotiateProtocolVersion,
  normalizeLocalControlSettings,
  parseLocalControlClientMessage,
  requiredScopeForCommand,
  requiredScopeForQuery
} from '../../../src/shared/localControl'
import {
  getLocalControlService,
  resetLocalControlServiceForTestsAsync
} from '../../../src/main/localControl/localControlService'
import { resetLocalControlIdempotencyForTests } from '../../../src/main/localControl/commandBridge'
import { setSyncRendererCommandExecutor } from '../../../src/main/localControl/rendererCommandBridge'
import { successFromDomainAction } from '../../../src/shared/productionControl/results'
import {
  emptyProductionStateSnapshot,
  setProductionStateProvider
} from '../../../src/main/localControl/stateProvider'
import {
  getLocalControlSecurityRuntime,
  resetLocalControlSecurityRuntimeForTests
} from '../../../src/main/localControl/securityRuntime'

async function freePort(): Promise<number> {
  const server = createServer()
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const address = server.address()
  if (!address || typeof address === 'string') {
    server.close()
    throw new Error('failed to allocate port')
  }
  const { port } = address
  await new Promise<void>((resolve, reject) =>
    server.close((err) => (err ? reject(err) : resolve()))
  )
  return port
}

function collectMessages(
  ws: WebSocket,
  count: number,
  timeoutMs = 3000
): Promise<Record<string, unknown>[]> {
  return new Promise((resolve, reject) => {
    const out: Record<string, unknown>[] = []
    const timer = setTimeout(() => {
      ws.off('message', onMessage)
      reject(new Error(`timeout waiting for ${count} messages, got ${out.length}`))
    }, timeoutMs)
    const onMessage = (data: WebSocket.RawData): void => {
      out.push(JSON.parse(String(data)) as Record<string, unknown>)
      if (out.length >= count) {
        clearTimeout(timer)
        ws.off('message', onMessage)
        resolve(out)
      }
    }
    ws.on('message', onMessage)
  })
}

async function openClient(port: number): Promise<WebSocket> {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`)
  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve())
    ws.once('error', reject)
  })
  return ws
}

async function hello(ws: WebSocket): Promise<void> {
  ws.send(JSON.stringify({ v: 1, type: 'hello', id: 'h', supportedVersions: [1] }))
  const msg = await waitMessage(ws)
  expect(msg).toMatchObject({ type: 'hello_ok', auth: 'required' })
}

async function pairAndAuth(
  ws: WebSocket,
  scopes: readonly string[] = LOCAL_CONTROL_FULL_CONTROL_SCOPES
): Promise<string> {
  const service = getLocalControlService()
  const pairing = await service.startPairing({
    scopes: scopes as typeof LOCAL_CONTROL_FULL_CONTROL_SCOPES
  })
  ws.send(
    JSON.stringify({
      v: 1,
      type: 'pair',
      id: 'pair',
      code: pairing.code,
      clientName: 'test-client'
    })
  )
  const pairOk = await waitMessage(ws)
  expect(pairOk.type).toBe('pair_ok')
  const token = String(pairOk.token)
  ws.send(JSON.stringify({ v: 1, type: 'auth', id: 'auth', token }))
  const authOk = await waitMessage(ws)
  expect(authOk).toMatchObject({ type: 'auth_ok' })
  return token
}

describe('localControl shared helpers', () => {
  it('defaults to disabled loopback and requires LAN acknowledgement', () => {
    expect(defaultLocalControlSettings().enabled).toBe(false)
    expect(normalizeLocalControlSettings({ enabled: true, bindMode: 'lan' })).toMatchObject({
      enabled: true,
      bindMode: 'loopback',
      lanExposureAcknowledgedAtMs: null
    })
    expect(
      normalizeLocalControlSettings({
        enabled: true,
        bindMode: 'lan',
        lanExposureAcknowledgedAtMs: 1_700_000_000_000
      })
    ).toMatchObject({ enabled: true, bindMode: 'lan' })
    expect(
      mergeLocalControlSettings(
        { enabled: true, bindMode: 'loopback', port: 18981 },
        { enabled: true }
      )
    ).toMatchObject({ enabled: true, bindMode: 'loopback', port: 18981 })
    expect(localControlBindHost('loopback')).toBe('127.0.0.1')
    expect(localControlBindHost('lan')).toBe('0.0.0.0')
    expect(negotiateProtocolVersion([1])).toBe(1)
    expect(negotiateProtocolVersion([99])).toBeNull()
  })

  it('maps command safety classes to permission scopes', () => {
    expect(requiredScopeForCommand({ id: 'live.take', liveSafetyClass: 'live_mutating' })).toBe(
      'presentation'
    )
    expect(requiredScopeForCommand({ id: 'timer.start', liveSafetyClass: 'safe' })).toBe(
      'timers_messages'
    )
    expect(requiredScopeForCommand({ id: 'service.start', liveSafetyClass: 'admin' })).toBe(
      'automation_admin'
    )
    expect(requiredScopeForQuery('status.outputs')).toBe('observe')
  })

  it('rejects forbidden schema fields and malformed frames', () => {
    expect(assertNoForbiddenKeys({ path: '/tmp' })).toMatch(/Forbidden/)
    expect(parseLocalControlClientMessage({ type: 'hello' }).ok).toBe(false)
    expect(
      parseLocalControlClientMessage({
        v: 1,
        type: 'hello',
        id: '1',
        supportedVersions: [1],
        sql: 'SELECT 1'
      }).ok
    ).toBe(false)
  })

  it('reports drop count when outbound capacity is exceeded', () => {
    const queue = new BoundedOutboundQueue<number>(2)
    expect(queue.push(1)).toBe(0)
    expect(queue.push(2)).toBe(0)
    expect(queue.push(3)).toBe(1)
    expect(queue.shift()).toBe(2)
    const limiter = new SlidingWindowRateLimiter(2)
    expect(limiter.allow(1000)).toBe(true)
    expect(limiter.allow(1000)).toBe(true)
    expect(limiter.allow(1000)).toBe(false)
  })
})

describe('LocalControlService', () => {
  beforeEach(async () => {
    await resetLocalControlServiceForTestsAsync()
    await resetLocalControlSecurityRuntimeForTests(null)
    resetLocalControlIdempotencyForTests()
    setSyncRendererCommandExecutor((req) =>
      successFromDomainAction({
        commandId: req.commandId,
        correlationId: req.correlationId,
        idempotencyKey: req.idempotencyKey,
        domainAction: 'clear',
        detail: 'test_renderer_executed',
        completedAtMs: Date.now()
      })
    )
    setProductionStateProvider(() => emptyProductionStateSnapshot(1_700_000_000_000))
  })

  afterEach(async () => {
    setSyncRendererCommandExecutor(null)
    await resetLocalControlServiceForTestsAsync()
  })

  it('serializes rapid service changes and cancels pending pairing on shutdown and revoke all', async () => {
    const service = getLocalControlService()
    const port = await freePort()
    const options = { scopes: LOCAL_CONTROL_READ_ONLY_SCOPES }
    await expect(service.startPairing(options)).rejects.toThrow('Enable local control')
    const changes = [true, false, true].map((enabled) => service.applySettings({ enabled, port }))
    expect((await Promise.all(changes)).map((s) => s.listening)).toEqual([true, false, true])
    const pairing = getLocalControlSecurityRuntime().pairing
    const first = await service.startPairing({ ...options, ttlMs: Number.NaN })
    expect(Number.isFinite(first.expiresAtMs)).toBe(true)
    await service.revokeAllClients()
    expect(pairing.getActive()).toBeNull()
    await service.startPairing(options)
    await service.applySettings({ enabled: false, port })
    expect(pairing.getActive()).toBeNull()
    expect(service.getStatus().listening).toBe(false)
  })

  it('restricts browser stage content and controls to explicit device roles', async () => {
    const service = getLocalControlService()
    const port = await freePort()
    await service.applySettings({ enabled: true, port })
    const address = 'http://127.0.0.1:' + port
    expect(await (await fetch(address + '/stage')).text()).toContain('VersAI Stage')
    const script = await (await fetch(address + '/stage.js')).text()
    expect(script).toContain('stage.current')
    rememberBrowserStage({
      liveOutputText: 'Test slide',
      browserStage: { next: 'Next line', key: 'D', chords: [['D', 'G']] },
      activeLiveSlide: { notes: 'PRIVATE' }
    } as unknown as StagePayload)
    const ws = await openClient(port)
    await hello(ws)
    const request = JSON.stringify({
      v: 1,
      type: 'query',
      id: 's',
      queryId: 'stage.current',
      params: { numbers: true }
    })
    ws.send(request)
    expect(await waitMessage(ws)).toMatchObject({ type: 'auth_required' })
    await pairAndAuth(ws, ['browser_stage'])
    ws.send(request)
    const feed = await waitMessage(ws)
    expect(feed).toMatchObject({
      values: { text: 'Test slide', next: 'Next line', chords: '1   4' }
    })
    expect(JSON.stringify(feed)).not.toContain('PRIVATE')
    ws.send(JSON.stringify({ v: 1, type: 'command', id: 'n', commandId: 'live.next' }))
    expect(await waitMessage(ws)).toMatchObject({ type: 'auth_required' })
    rememberBrowserStage({ isBlackout: true, liveOutputText: 'Test slide' } as StagePayload)
    ws.send(request)
    expect(await waitMessage(ws)).toMatchObject({ values: { text: '', next: '', chords: '' } })
    ws.close()
  })

  it('does not listen when disabled', async () => {
    const service = getLocalControlService()
    const status = await service.applySettings({ enabled: false, port: 18981 })
    expect(status.listening).toBe(false)
  })

  it('serves public health/discovery but requires pairing before commands', async () => {
    const port = await freePort()
    const service = getLocalControlService()
    const status = await service.applySettings({
      enabled: true,
      bindMode: 'loopback',
      port,
      rateLimitPerSec: 100
    })
    expect(status.listening).toBe(true)
    expect(status.host).toBe('127.0.0.1')

    const health = await fetch(`http://127.0.0.1:${port}/health`).then((r) => r.json())
    expect(health).toMatchObject({
      ok: true,
      process: 'healthy',
      bindMode: 'loopback',
      auth: 'required',
      command: 'degraded'
    })

    const discovery = await fetch(`http://127.0.0.1:${port}/discovery`).then((r) => r.json())
    expect(discovery).toMatchObject({
      service: 'versai-local-control',
      wsPath: '/ws'
    })
    expect(JSON.stringify(discovery)).not.toMatch(/sql|electron|churchLogoPath|tokenHash/i)

    const ws = await openClient(port)
    await hello(ws)
    ws.send(
      JSON.stringify({
        v: 1,
        type: 'command',
        id: 'c0',
        commandId: 'live.clear',
        target: { kind: 'none', id: null }
      })
    )
    const denied = await waitMessage(ws)
    expect(denied).toMatchObject({ type: 'auth_required' })

    await pairAndAuth(ws)
    ws.send(
      JSON.stringify({
        v: 1,
        type: 'command',
        id: 'c1',
        commandId: 'live.clear',
        idempotencyKey: 'idem-clear-1',
        target: { kind: 'none', id: null }
      })
    )
    const result = await waitMessage(ws)
    expect(result.type).toBe('command_result')
    expect((result.result as { ok: boolean }).ok).toBe(true)

    ws.send(
      JSON.stringify({
        v: 1,
        type: 'command',
        id: 'c2',
        commandId: 'live.clear',
        idempotencyKey: 'idem-clear-1',
        target: { kind: 'none', id: null }
      })
    )
    const replay = await waitMessage(ws)
    expect((replay.result as { replayed?: boolean }).replayed).toBe(true)

    const audit = await service.getAudit(20)
    expect(audit.some((e) => e.kind === 'command' && e.resultCode === 'ok')).toBe(true)
    expect(JSON.stringify(audit)).not.toMatch(/v1\./)

    ws.close()
  })

  it('rejects commands before handshake and unsupported versions', async () => {
    const port = await freePort()
    await getLocalControlService().applySettings({
      enabled: true,
      bindMode: 'loopback',
      port,
      rateLimitPerSec: 100
    })
    const ws = await openClient(port)
    ws.send(
      JSON.stringify({
        v: 1,
        type: 'command',
        id: 'early',
        commandId: 'live.clear',
        target: { kind: 'none', id: null }
      })
    )
    const err = await waitMessage(ws)
    expect(err).toMatchObject({ type: 'error', code: 'handshake_required' })

    const ws2 = await openClient(port)
    ws2.send(JSON.stringify({ v: 1, type: 'hello', id: 'bad', supportedVersions: [99] }))
    const reject = await waitMessage(ws2)
    expect(reject).toMatchObject({ type: 'hello_reject', code: 'unsupported_version' })
    await new Promise<void>((resolve) => ws2.once('close', () => resolve()))
    ws.close()
  })

  it('enforces read-only scopes and denies escalation', async () => {
    const port = await freePort()
    await getLocalControlService().applySettings({
      enabled: true,
      bindMode: 'loopback',
      port,
      rateLimitPerSec: 100
    })
    const ws = await openClient(port)
    await hello(ws)
    await pairAndAuth(ws, LOCAL_CONTROL_READ_ONLY_SCOPES)
    ws.send(
      JSON.stringify({
        v: 1,
        type: 'command',
        id: 'take',
        commandId: 'live.take',
        target: { kind: 'none', id: null }
      })
    )
    const denied = await waitMessage(ws)
    expect(denied).toMatchObject({ type: 'auth_required' })
    ws.send(
      JSON.stringify({
        v: 1,
        type: 'subscribe',
        id: 'sub',
        eventIds: ['feedback.output_mode'],
        wantSnapshot: true
      })
    )
    const snap = await waitMessage(ws)
    expect(snap).toMatchObject({ type: 'snapshot', seq: 1 })
    ws.close()
  })

  it('rejects pairing replay and expires codes on clock advance', async () => {
    const port = await freePort()
    const service = getLocalControlService()
    await resetLocalControlSecurityRuntimeForTests(null)
    let now = 1_700_000_000_000
    const { getLocalControlSecurityRuntime } =
      await import('../../../src/main/localControl/securityRuntime')
    getLocalControlSecurityRuntime().setNowMs(() => now)
    await service.applySettings({
      enabled: true,
      bindMode: 'loopback',
      port,
      rateLimitPerSec: 100
    })
    const pairing = await service.startPairing({
      scopes: LOCAL_CONTROL_FULL_CONTROL_SCOPES,
      ttlMs: 30_000
    })
    const ws = await openClient(port)
    await hello(ws)
    ws.send(JSON.stringify({ v: 1, type: 'pair', id: 'p1', code: pairing.code }))
    const ok = await waitMessage(ws)
    expect(ok.type).toBe('pair_ok')
    ws.send(JSON.stringify({ v: 1, type: 'pair', id: 'p2', code: pairing.code }))
    const replay = await waitMessage(ws)
    expect(replay).toMatchObject({ type: 'pair_denied', code: 'invalid' })

    const pairing2 = await service.startPairing({
      scopes: LOCAL_CONTROL_FULL_CONTROL_SCOPES,
      ttlMs: 30_000
    })
    now += 60_000
    ws.send(JSON.stringify({ v: 1, type: 'pair', id: 'p3', code: pairing2.code }))
    const expired = await waitMessage(ws)
    expect(expired).toMatchObject({ type: 'pair_denied', code: 'expired' })
    ws.close()
  })

  it('expires live sessions when credential expiry elapses', async () => {
    const port = await freePort()
    const service = getLocalControlService()
    await resetLocalControlSecurityRuntimeForTests(null)
    let now = 1_700_000_000_000
    const { getLocalControlSecurityRuntime } =
      await import('../../../src/main/localControl/securityRuntime')
    getLocalControlSecurityRuntime().setNowMs(() => now)
    await service.applySettings({
      enabled: true,
      bindMode: 'loopback',
      port,
      rateLimitPerSec: 100
    })
    const pairing = await service.startPairing({
      scopes: LOCAL_CONTROL_FULL_CONTROL_SCOPES,
      credentialExpiresAtMs: now + 10_000
    })
    const ws = await openClient(port)
    await hello(ws)
    ws.send(JSON.stringify({ v: 1, type: 'pair', id: 'p', code: pairing.code }))
    const pairOk = await waitMessage(ws)
    ws.send(JSON.stringify({ v: 1, type: 'auth', id: 'a', token: String(pairOk.token) }))
    await waitMessage(ws)
    now += 20_000
    ws.send(
      JSON.stringify({
        v: 1,
        type: 'command',
        id: 'late',
        commandId: 'live.clear',
        target: { kind: 'none', id: null }
      })
    )
    const denied = await waitMessage(ws)
    expect(denied).toMatchObject({ type: 'auth_required' })
    ws.close()
  })

  it('locks out after repeated pairing failures', async () => {
    const port = await freePort()
    const service = getLocalControlService()
    await service.applySettings({
      enabled: true,
      bindMode: 'loopback',
      port,
      rateLimitPerSec: 200
    })
    await service.startPairing({ scopes: LOCAL_CONTROL_FULL_CONTROL_SCOPES })
    const ws = await openClient(port)
    await hello(ws)
    for (let i = 0; i < 5; i += 1) {
      ws.send(JSON.stringify({ v: 1, type: 'pair', id: `bad-${i}`, code: 'DEADBEEF' }))
      await waitMessage(ws)
    }
    ws.send(JSON.stringify({ v: 1, type: 'pair', id: 'locked', code: 'DEADBEEF' }))
    const locked = await waitMessage(ws)
    expect(locked).toMatchObject({ type: 'pair_denied', code: 'locked' })
    ws.close()
  })

  it('revokes a client and drops its sessions', async () => {
    const port = await freePort()
    const service = getLocalControlService()
    await service.applySettings({
      enabled: true,
      bindMode: 'loopback',
      port,
      rateLimitPerSec: 100
    })
    const ws = await openClient(port)
    await hello(ws)
    await pairAndAuth(ws)
    const clients = await service.listClients()
    expect(clients.length).toBe(1)
    const clientId = clients[0].clientId
    await service.revokeClient(clientId)
    await new Promise<void>((resolve) => ws.once('close', () => resolve()))
    expect(service.getStatus().activeConnections).toBe(0)

    const ws2 = await openClient(port)
    await hello(ws2)
    // Old token should fail — re-pair for a fresh denial path via auth with garbage
    ws2.send(JSON.stringify({ v: 1, type: 'auth', id: 'a', token: 'v1.not-a-real-token' }))
    const denied = await waitMessage(ws2)
    expect(denied).toMatchObject({ type: 'auth_denied' })
    ws2.close()
  })

  it('supports concurrent authenticated clients', async () => {
    const port = await freePort()
    const service = getLocalControlService()
    await service.applySettings({
      enabled: true,
      bindMode: 'loopback',
      port,
      rateLimitPerSec: 200
    })
    const a = await openClient(port)
    const b = await openClient(port)
    await hello(a)
    await hello(b)
    await pairAndAuth(a)
    await pairAndAuth(b)
    expect(service.getConnectionInventory().filter((c) => c.authenticated)).toHaveLength(2)
    a.close()
    b.close()
  })

  it('survives rapid reconnect without leaking sessions', async () => {
    const port = await freePort()
    const service = getLocalControlService()
    await service.applySettings({
      enabled: true,
      bindMode: 'loopback',
      port,
      rateLimitPerSec: 100
    })

    for (let i = 0; i < 3; i += 1) {
      const ws = await openClient(port)
      await hello(ws)
      ws.close()
      await new Promise<void>((resolve) => ws.once('close', () => resolve()))
    }
    for (let t = 0; t < 20 && service.getStatus().activeConnections > 0; t += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10))
    }

    expect(service.getStatus().activeConnections).toBe(0)

    const ws = await openClient(port)
    await hello(ws)
    await pairAndAuth(ws)
    ws.send(
      JSON.stringify({
        v: 1,
        type: 'command',
        id: 'after-reconnect',
        commandId: 'live.clear',
        idempotencyKey: 'reconnect-1',
        target: { kind: 'none', id: null }
      })
    )
    const result = await waitMessage(ws)
    expect(result.type).toBe('command_result')
    expect((result.result as { ok: boolean }).ok).toBe(true)
    ws.close()
  })

  it('requires LAN acknowledgement and still requires auth on LAN', async () => {
    const port = await freePort()
    const service = getLocalControlService()
    const withoutAck = await service.applySettings({
      enabled: true,
      bindMode: 'lan',
      port,
      rateLimitPerSec: 100
    })
    expect(withoutAck.host).toBe('127.0.0.1')

    await service.applySettings({
      enabled: true,
      bindMode: 'lan',
      port,
      rateLimitPerSec: 100,
      lanExposureAcknowledgedAtMs: Date.now()
    })
    expect(service.getStatus().host).toBe('0.0.0.0')
    const info = service.getLanExposureInfo()
    expect(info.firewallGuidance.length).toBeGreaterThan(20)
    expect(info.addresses.length).toBeGreaterThan(0)

    const ws = await openClient(port)
    await hello(ws)
    ws.send(
      JSON.stringify({
        v: 1,
        type: 'command',
        id: 'c',
        commandId: 'live.clear',
        target: { kind: 'none', id: null }
      })
    )
    const denied = await waitMessage(ws)
    expect(denied).toMatchObject({ type: 'auth_required' })
    ws.close()

    await service.applySettings({ enabled: false, port })
    expect(service.getStatus().listening).toBe(false)
    await service.applySettings({ enabled: true, bindMode: 'loopback', port, rateLimitPerSec: 100 })
    expect(service.getStatus().listening).toBe(true)
  })

  it('emits gap/backpressure on soft-cap drops and keeps control frames from evicting snapshots', async () => {
    const port = await freePort()
    const service = getLocalControlService()
    await service.applySettings({
      enabled: true,
      bindMode: 'loopback',
      port,
      rateLimitPerSec: 200,
      outboundQueueCapacity: 3
    })

    const ws = await openClient(port)
    await hello(ws)
    await pairAndAuth(ws)

    service.pauseOutboundFlushForTests()
    const pending: Promise<Record<string, unknown>[]> = collectMessages(ws, 5)

    const seq1 = service.enqueueTestSnapshotForTests()
    const seq2 = service.enqueueTestSnapshotForTests()
    const seq3 = service.enqueueTestSnapshotForTests()
    expect(seq1).toBe(1)
    expect(seq2).toBe(2)
    expect(seq3).toBe(3)

    ws.send(JSON.stringify({ v: 1, type: 'ping', id: 'p1' }))

    const early = await pending
    expect(early.filter((m) => m.type === 'gap')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'gap', fromSeq: 1, toSeq: 1 }),
        expect.objectContaining({ type: 'gap', fromSeq: 2, toSeq: 2 })
      ])
    )
    expect(early.some((m) => m.type === 'pong' && m.id === 'p1')).toBe(true)

    const afterResume = collectMessages(ws, 1)
    service.resumeOutboundFlushForTests()
    const flushed = await afterResume
    expect(flushed[0]).toMatchObject({ type: 'snapshot', seq: 3 })
    ws.close()
  })
})
