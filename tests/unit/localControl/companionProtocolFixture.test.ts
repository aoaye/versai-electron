import { createServer } from 'http'
import WebSocket from 'ws'
import { LOCAL_CONTROL_FULL_CONTROL_SCOPES } from '../../../src/shared/localControl'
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
import { resetLocalControlSecurityRuntimeForTests } from '../../../src/main/localControl/securityRuntime'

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
    const timer = setTimeout(() => reject(new Error('timeout waiting for ws message')), 4000)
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

async function openClient(port: number): Promise<WebSocket> {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`)
  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve())
    ws.once('error', reject)
  })
  return ws
}

/**
 * Companion-shaped client: hello → pair → auth → subscribe+snapshot → commands.
 * Feedback updates variables only — never enqueues commands (loop prevention).
 */
class CompanionProtocolFixture {
  variables: Record<string, unknown> = {}
  commandsSent = 0
  private applyingFeedback = false

  constructor(private readonly ws: WebSocket) {}

  applyAuthoritative(values: Record<string, unknown>): void {
    this.applyingFeedback = true
    try {
      Object.assign(this.variables, values)
    } finally {
      this.applyingFeedback = false
    }
  }

  async hello(): Promise<void> {
    this.ws.send(JSON.stringify({ v: 1, type: 'hello', id: 'h', supportedVersions: [1] }))
    const msg = await waitMessage(this.ws)
    expect(msg.type).toBe('hello_ok')
  }

  async pairAndAuth(code: string): Promise<string> {
    this.ws.send(
      JSON.stringify({ v: 1, type: 'pair', id: 'p', code, clientName: 'companion-fixture' })
    )
    const pairOk = await waitMessage(this.ws)
    expect(pairOk.type).toBe('pair_ok')
    const token = String(pairOk.token)
    this.ws.send(JSON.stringify({ v: 1, type: 'auth', id: 'a', token }))
    const authOk = await waitMessage(this.ws)
    expect(authOk.type).toBe('auth_ok')
    return token
  }

  async subscribeSnapshot(): Promise<void> {
    this.ws.send(
      JSON.stringify({
        v: 1,
        type: 'subscribe',
        id: 'sub',
        eventIds: [
          'feedback.output_mode',
          'feedback.live_item_id',
          'feedback.live_slide_id',
          'feedback.preview_item_id'
        ],
        wantSnapshot: true
      })
    )
    const snap = await waitMessage(this.ws)
    expect(snap.type).toBe('snapshot')
    this.applyAuthoritative((snap.values as Record<string, unknown>) ?? {})
  }

  async command(
    commandId: string,
    target?: { kind: string; id: string | null }
  ): Promise<Record<string, unknown>> {
    if (this.applyingFeedback) {
      throw new Error('feedback loop: command during feedback apply')
    }
    this.commandsSent += 1
    this.ws.send(
      JSON.stringify({
        v: 1,
        type: 'command',
        id: `c-${this.commandsSent}`,
        commandId,
        target: target ?? { kind: 'none', id: null },
        idempotencyKey: `idem-${commandId}-${this.commandsSent}`
      })
    )
    return waitMessage(this.ws)
  }
}

describe('Companion protocol fixtures (VRS-233)', () => {
  beforeEach(async () => {
    await resetLocalControlServiceForTestsAsync()
    await resetLocalControlSecurityRuntimeForTests(null)
    resetLocalControlIdempotencyForTests()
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
    setProductionStateProvider(() => ({
      ...emptyProductionStateSnapshot(1_700_000_000_000),
      outputMode: 'logo',
      liveItemId: 'item-1',
      liveSlideId: 'slide-1',
      previewItemId: 'item-2'
    }))
  })

  afterEach(async () => {
    setSyncRendererCommandExecutor(null)
    await resetLocalControlServiceForTestsAsync()
  })

  it('pairs, applies snapshot feedback, runs AC commands, and reconnects without loops', async () => {
    const port = await freePort()
    const service = getLocalControlService()
    await service.applySettings({
      enabled: true,
      bindMode: 'loopback',
      port,
      rateLimitPerSec: 200
    })

    const pairing = await service.startPairing({ scopes: LOCAL_CONTROL_FULL_CONTROL_SCOPES })
    const ws = await openClient(port)
    const client = new CompanionProtocolFixture(ws)
    await client.hello()
    await client.pairAndAuth(pairing.code)
    await client.subscribeSnapshot()

    expect(client.variables['feedback.output_mode']).toBe('logo')
    expect(client.variables['feedback.live_item_id']).toBe('item-1')

    for (const commandId of [
      'live.take',
      'live.next',
      'live.previous',
      'live.clear',
      'live.blackout',
      'live.logo'
    ]) {
      const result = await client.command(commandId)
      expect(result.type).toBe('command_result')
      expect((result.result as { ok: boolean }).ok).toBe(true)
    }

    // Missing target must not fall back
    const denied = await client.command('agenda.select_item', { kind: 'agenda_item', id: null })
    expect(denied.type).toBe('command_result')
    expect((denied.result as { ok: boolean }).ok).toBe(false)

    const beforeReconnect = client.commandsSent
    ws.close()
    await new Promise<void>((resolve) => ws.once('close', () => resolve()))

    const ws2 = await openClient(port)
    const client2 = new CompanionProtocolFixture(ws2)
    // Re-pair with a fresh code (token still valid from first pair is fine — use auth token path)
    const pairing2 = await service.startPairing({ scopes: LOCAL_CONTROL_FULL_CONTROL_SCOPES })
    await client2.hello()
    await client2.pairAndAuth(pairing2.code)
    await client2.subscribeSnapshot()
    expect(client2.variables['feedback.output_mode']).toBe('logo')
    // Snapshot apply must not have sent commands
    expect(client2.commandsSent).toBe(0)
    expect(beforeReconnect).toBeGreaterThan(0)
    ws2.close()
  })
})
