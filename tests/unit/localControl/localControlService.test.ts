import { createServer } from 'http'
import WebSocket from 'ws'
import {
  BoundedOutboundQueue,
  SlidingWindowRateLimiter,
  assertNoForbiddenKeys,
  defaultLocalControlSettings,
  localControlBindHost,
  mergeLocalControlSettings,
  negotiateProtocolVersion,
  normalizeLocalControlSettings,
  parseLocalControlClientMessage
} from '../../../src/shared/localControl'
import {
  getLocalControlService,
  resetLocalControlServiceForTestsAsync
} from '../../../src/main/localControl/localControlService'
import { resetLocalControlIdempotencyForTests } from '../../../src/main/localControl/commandBridge'
import {
  emptyProductionStateSnapshot,
  setProductionStateProvider
} from '../../../src/main/localControl/stateProvider'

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

function waitMessage(ws: WebSocket): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout waiting for ws message')), 3000)
    ws.once('message', (data) => {
      clearTimeout(timer)
      resolve(JSON.parse(String(data)) as Record<string, unknown>)
    })
    ws.once('error', (err) => {
      clearTimeout(timer)
      reject(err)
    })
  })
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

describe('localControl shared helpers', () => {
  it('defaults to disabled loopback and normalizes LAN bind', () => {
    expect(defaultLocalControlSettings().enabled).toBe(false)
    expect(normalizeLocalControlSettings({ enabled: true, bindMode: 'lan' })).toMatchObject({
      enabled: true,
      bindMode: 'lan'
    })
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
    resetLocalControlIdempotencyForTests()
    setProductionStateProvider(() => emptyProductionStateSnapshot(1_700_000_000_000))
  })

  afterEach(async () => {
    await resetLocalControlServiceForTestsAsync()
  })

  it('does not listen when disabled', async () => {
    const service = getLocalControlService()
    const status = await service.applySettings({ enabled: false, port: 18981 })
    expect(status.listening).toBe(false)
  })

  it('serves health and discovery on loopback and negotiates protocol version', async () => {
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
      auth: 'not_required',
      command: 'degraded'
    })
    expect(health.output).toBe('unknown')
    expect(health.entitlement).toBe('unknown')

    const discovery = await fetch(`http://127.0.0.1:${port}/discovery`).then((r) => r.json())
    expect(discovery).toMatchObject({
      service: 'versai-local-control',
      wsPath: '/ws'
    })
    expect(JSON.stringify(discovery)).not.toMatch(/sql|electron|churchLogoPath/i)

    const ws = await openClient(port)
    ws.send(JSON.stringify({ v: 1, type: 'hello', id: 'h1', supportedVersions: [1] }))
    const helloOk = await waitMessage(ws)
    expect(helloOk).toMatchObject({ type: 'hello_ok', protocolVersion: 1 })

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
      ws.send(JSON.stringify({ v: 1, type: 'hello', id: `h-${i}`, supportedVersions: [1] }))
      const hello = await waitMessage(ws)
      expect(hello).toMatchObject({ type: 'hello_ok' })
      ws.close()
      await new Promise<void>((resolve) => ws.once('close', () => resolve()))
    }

    expect(service.getStatus().activeConnections).toBe(0)

    const ws = await openClient(port)
    ws.send(JSON.stringify({ v: 1, type: 'hello', id: 'final', supportedVersions: [1] }))
    await waitMessage(ws)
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

  it('requires auth for LAN control and cleans up on restart', async () => {
    const port = await freePort()
    const service = getLocalControlService()
    await service.applySettings({
      enabled: true,
      bindMode: 'lan',
      port,
      rateLimitPerSec: 100
    })
    expect(service.getStatus().host).toBe('0.0.0.0')

    const ws = await openClient(port)
    ws.send(JSON.stringify({ v: 1, type: 'hello', id: 'h', supportedVersions: [1] }))
    const hello = await waitMessage(ws)
    expect(hello).toMatchObject({ type: 'hello_ok', auth: 'required', bindMode: 'lan' })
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
    ws.send(JSON.stringify({ v: 1, type: 'hello', id: 'h', supportedVersions: [1] }))
    await waitMessage(ws)

    service.pauseOutboundFlushForTests()
    const pending: Promise<Record<string, unknown>[]> = collectMessages(ws, 5)

    // softCap = capacity - 2 = 1 → second/third snapshots drop seq 1 and 2 with honest gaps
    const seq1 = service.enqueueTestSnapshotForTests()
    const seq2 = service.enqueueTestSnapshotForTests()
    const seq3 = service.enqueueTestSnapshotForTests()
    expect(seq1).toBe(1)
    expect(seq2).toBe(2)
    expect(seq3).toBe(3)

    // Control frame must not silently evict the queued snapshot (uses sendImmediate)
    ws.send(JSON.stringify({ v: 1, type: 'ping', id: 'p1' }))

    const early = await pending
    expect(early.filter((m) => m.type === 'gap')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'gap', fromSeq: 1, toSeq: 1 }),
        expect.objectContaining({ type: 'gap', fromSeq: 2, toSeq: 2 })
      ])
    )
    expect(early.filter((m) => m.type === 'backpressure')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'backpressure', dropped: 1, seq: 1 }),
        expect.objectContaining({ type: 'backpressure', dropped: 1, seq: 2 })
      ])
    )
    expect(early.some((m) => m.type === 'pong' && m.id === 'p1')).toBe(true)

    const afterResume = collectMessages(ws, 1)
    service.resumeOutboundFlushForTests()
    const flushed = await afterResume
    expect(flushed[0]).toMatchObject({ type: 'snapshot', seq: 3 })
    ws.close()
  })

  it('returns a subscribe snapshot for subscribed feedback events', async () => {
    const port = await freePort()
    await getLocalControlService().applySettings({
      enabled: true,
      bindMode: 'loopback',
      port,
      rateLimitPerSec: 100
    })
    const ws = await openClient(port)
    ws.send(JSON.stringify({ v: 1, type: 'hello', id: 'h', supportedVersions: [1] }))
    await waitMessage(ws)
    ws.send(
      JSON.stringify({
        v: 1,
        type: 'subscribe',
        id: 'sub1',
        eventIds: ['feedback.output_mode'],
        wantSnapshot: true
      })
    )
    const snap = await waitMessage(ws)
    expect(snap).toMatchObject({ type: 'snapshot', id: 'sub1', seq: 1 })
    expect(snap.values).toEqual(expect.any(Object))
    ws.close()
  })
})
