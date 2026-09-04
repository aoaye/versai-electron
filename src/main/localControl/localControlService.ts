import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'http'
import { WebSocketServer, type WebSocket } from 'ws'
import {
  BoundedOutboundQueue,
  LOCAL_CONTROL_PROTOCOL_VERSION,
  LOCAL_CONTROL_SUPPORTED_PROTOCOL_VERSIONS,
  SlidingWindowRateLimiter,
  buildLocalControlDiscovery,
  buildLocalControlHealth,
  localControlBindHost,
  localControlMaxConnections,
  negotiateProtocolVersion,
  normalizeLocalControlSettings,
  parseLocalControlClientMessage,
  type LocalControlServerMessage,
  type LocalControlSettings
} from '../../shared/localControl'
import { PRODUCTION_CONTROL_REGISTRY_VERSION } from '../../shared/productionControl/types'
import { deriveProductionFeedback } from '../../shared/productionControl'
import { localControlAllowsCommands, resolveLocalControlAuthMode } from './authPlaceholder'
import {
  executeLocalControlCommand,
  executeLocalControlQuery,
  getLocalControlRegistry
} from './commandBridge'
import type { ProductionTargetKind } from '../../shared/productionControl/types'
import { getProductionStateSnapshot } from './stateProvider'

type SessionPhase = 'awaiting_hello' | 'ready' | 'closing'

interface ClientSession {
  socket: WebSocket
  phase: SessionPhase
  rateLimiter: SlidingWindowRateLimiter
  outbound: BoundedOutboundQueue<LocalControlServerMessage>
  subscriptions: Set<string>
  seq: number
  flushScheduled: boolean
  strikeCount: number
}

export interface LocalControlServiceStatus {
  settings: LocalControlSettings
  listening: boolean
  host: string
  port: number
  activeConnections: number
}

export class LocalControlService {
  private settings = normalizeLocalControlSettings(undefined)
  private server: Server | null = null
  private wss: WebSocketServer | null = null
  private sessions = new Set<ClientSession>()
  private stopping = false
  private outboundFlushPausedForTests = false

  private listenReady: Promise<void> | null = null

  getStatus(): LocalControlServiceStatus {
    return {
      settings: this.settings,
      listening: this.server != null && this.server.listening,
      host: localControlBindHost(this.settings.bindMode),
      port: this.settings.port,
      activeConnections: this.sessions.size
    }
  }

  async applySettings(raw: unknown): Promise<LocalControlServiceStatus> {
    const next = normalizeLocalControlSettings(raw)
    const changed =
      next.enabled !== this.settings.enabled ||
      next.bindMode !== this.settings.bindMode ||
      next.port !== this.settings.port ||
      next.maxPayloadBytes !== this.settings.maxPayloadBytes ||
      next.rateLimitPerSec !== this.settings.rateLimitPerSec ||
      next.outboundQueueCapacity !== this.settings.outboundQueueCapacity
    this.settings = next
    if (!changed && this.server != null && this.server.listening) {
      return this.getStatus()
    }
    await this.stopAsync()
    if (this.settings.enabled) {
      await this.startAsync()
    }
    return this.getStatus()
  }

  /** Sync helper for app lifecycle — fire and forget listen. Prefer applySettings in tests. */
  applySettingsSync(raw: unknown): void {
    void this.applySettings(raw)
  }

  async startAsync(): Promise<void> {
    if (this.server || !this.settings.enabled) return
    this.stopping = false
    const host = localControlBindHost(this.settings.bindMode)
    const server = createServer((req, res) => {
      void this.handleHttp(req, res)
    })
    const wss = new WebSocketServer({
      noServer: true,
      maxPayload: this.settings.maxPayloadBytes
    })

    server.on('upgrade', (req, socket, head) => {
      if (this.stopping || !this.server) {
        socket.destroy()
        return
      }
      const url = new URL(req.url ?? '/', `http://${host}`)
      if (url.pathname !== '/ws') {
        socket.destroy()
        return
      }
      if (this.sessions.size >= localControlMaxConnections(this.settings.bindMode)) {
        socket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n')
        socket.destroy()
        return
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        if (this.stopping) {
          ws.close()
          return
        }
        this.attachSession(ws)
      })
    })

    this.listenReady = new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(this.settings.port, host, () => resolve())
    })
    await this.listenReady
    this.server = server
    this.wss = wss
  }

  start(): void {
    void this.startAsync()
  }

  async stopAsync(): Promise<void> {
    this.stopping = true
    for (const session of [...this.sessions]) {
      this.closeSession(session)
    }
    this.sessions.clear()
    const wss = this.wss
    const server = this.server
    this.wss = null
    this.server = null
    this.listenReady = null
    await new Promise<void>((resolve) => {
      if (wss) {
        wss.close(() => resolve())
      } else {
        resolve()
      }
    })
    await new Promise<void>((resolve) => {
      if (server) {
        server.close(() => resolve())
      } else {
        resolve()
      }
    })
    this.stopping = false
  }

  stop(): void {
    void this.stopAsync()
  }

  private handleHttp(req: IncomingMessage, res: ServerResponse): void {
    const host = localControlBindHost(this.settings.bindMode)
    const url = new URL(req.url ?? '/', `http://${host}`)
    if (req.method !== 'GET') {
      res.writeHead(405, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'method_not_allowed' }))
      return
    }
    if (url.pathname === '/health') {
      const body = buildLocalControlHealth({
        settings: this.settings,
        listening: this.server != null,
        activeConnections: this.sessions.size,
        auth: resolveLocalControlAuthMode(this.settings.bindMode),
        command: localControlAllowsCommands(this.settings.bindMode) ? 'degraded' : 'unavailable',
        output: 'unknown',
        entitlement: 'unknown',
        process: this.stopping ? 'stopping' : 'healthy'
      })
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store'
      })
      res.end(JSON.stringify(body))
      return
    }
    if (url.pathname === '/discovery' || url.pathname === '/.well-known/versai-local-control') {
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store'
      })
      res.end(JSON.stringify(buildLocalControlDiscovery(this.settings)))
      return
    }
    res.writeHead(404, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: 'not_found' }))
  }

  private attachSession(socket: WebSocket): void {
    const session: ClientSession = {
      socket,
      phase: 'awaiting_hello',
      rateLimiter: new SlidingWindowRateLimiter(this.settings.rateLimitPerSec),
      outbound: new BoundedOutboundQueue(this.settings.outboundQueueCapacity),
      subscriptions: new Set(),
      seq: 0,
      flushScheduled: false,
      strikeCount: 0
    }
    this.sessions.add(session)
    socket.on('message', (data, isBinary) => {
      void this.onMessage(session, data, isBinary)
    })
    socket.on('close', () => {
      this.sessions.delete(session)
    })
    socket.on('error', () => {
      this.closeSession(session)
    })
  }

  private closeSession(session: ClientSession): void {
    session.phase = 'closing'
    session.outbound.clear()
    try {
      session.socket.close()
    } catch {
      // ignore
    }
    this.sessions.delete(session)
  }

  private enqueue(session: ClientSession, message: LocalControlServerMessage): void {
    const sequenced = message.type === 'snapshot' || message.type === 'event'
    // Control/result/error frames bypass the bounded queue so they cannot silently
    // evict sequenced snapshots/events (AC: gaps require honest resynchronization).
    if (!sequenced) {
      this.sendImmediate(session, message)
      return
    }

    // Soft cap leaves headroom; only sequenced frames live in the queue.
    const softCap = Math.max(1, this.settings.outboundQueueCapacity - 2)
    while (session.outbound.depth >= softCap) {
      const dropped = session.outbound.shift()
      const droppedSeq =
        dropped && (dropped.type === 'snapshot' || dropped.type === 'event')
          ? dropped.seq
          : session.seq
      this.sendImmediate(session, {
        v: LOCAL_CONTROL_PROTOCOL_VERSION,
        type: 'gap',
        fromSeq: droppedSeq,
        toSeq: droppedSeq
      })
      this.sendImmediate(session, {
        v: LOCAL_CONTROL_PROTOCOL_VERSION,
        type: 'backpressure',
        dropped: 1,
        seq: droppedSeq
      })
    }

    const silentDrops = session.outbound.push(message)
    if (silentDrops > 0) {
      // Defensive: softCap should prevent this; still emit honest gaps if capacity races.
      this.sendImmediate(session, {
        v: LOCAL_CONTROL_PROTOCOL_VERSION,
        type: 'gap',
        fromSeq: Math.max(0, session.seq - silentDrops),
        toSeq: session.seq
      })
      this.sendImmediate(session, {
        v: LOCAL_CONTROL_PROTOCOL_VERSION,
        type: 'backpressure',
        dropped: silentDrops,
        seq: session.seq
      })
    }
    this.scheduleFlush(session)
  }

  private scheduleFlush(session: ClientSession): void {
    if (session.flushScheduled) return
    session.flushScheduled = true
    queueMicrotask(() => {
      session.flushScheduled = false
      this.flush(session)
    })
  }

  private flush(session: ClientSession): void {
    if (this.outboundFlushPausedForTests) return
    if (session.socket.readyState !== session.socket.OPEN) return
    while (session.outbound.depth > 0) {
      if (session.socket.bufferedAmount > this.settings.maxPayloadBytes) {
        // Honest backpressure: stop pushing until the socket drains.
        this.scheduleFlush(session)
        return
      }
      const next = session.outbound.shift()
      if (!next) break
      session.socket.send(JSON.stringify(next))
    }
  }

  /** @internal Jest only — hold sequenced frames in the outbound queue. */
  pauseOutboundFlushForTests(): void {
    this.outboundFlushPausedForTests = true
  }

  /** @internal Jest only */
  resumeOutboundFlushForTests(): void {
    this.outboundFlushPausedForTests = false
    for (const session of this.sessions) {
      this.scheduleFlush(session)
    }
  }

  /** @internal Jest only — enqueue a sequenced snapshot for soft-cap tests. */
  enqueueTestSnapshotForTests(): number {
    let seq = 0
    for (const session of this.sessions) {
      if (session.phase !== 'ready') continue
      session.seq += 1
      seq = session.seq
      this.enqueue(session, {
        v: LOCAL_CONTROL_PROTOCOL_VERSION,
        type: 'snapshot',
        seq: session.seq,
        values: {}
      })
    }
    return seq
  }

  private sendImmediate(session: ClientSession, message: LocalControlServerMessage): void {
    if (session.socket.readyState === session.socket.OPEN) {
      session.socket.send(JSON.stringify(message))
    }
  }

  private strike(session: ClientSession, code: string, message: string, id?: string): void {
    this.enqueue(session, {
      v: LOCAL_CONTROL_PROTOCOL_VERSION,
      type: 'error',
      id,
      code,
      message
    })
    session.strikeCount += 1
    if (session.strikeCount >= 5) {
      this.closeSession(session)
    }
  }

  private async onMessage(
    session: ClientSession,
    data: WebSocket.RawData,
    isBinary: boolean
  ): Promise<void> {
    if (isBinary) {
      this.strike(session, 'binary_not_allowed', 'Binary frames are not supported')
      return
    }
    const text = typeof data === 'string' ? data : data.toString('utf8')
    if (Buffer.byteLength(text, 'utf8') > this.settings.maxPayloadBytes) {
      this.strike(session, 'payload_too_large', 'Frame exceeds maxPayloadBytes')
      return
    }
    if (!session.rateLimiter.allow()) {
      this.strike(session, 'rate_limited', 'Inbound rate limit exceeded')
      return
    }

    let json: unknown
    try {
      json = JSON.parse(text) as unknown
    } catch {
      this.strike(session, 'invalid_json', 'Frame is not valid JSON')
      return
    }

    const parsed = parseLocalControlClientMessage(json)
    if (!parsed.ok) {
      this.strike(session, parsed.code, parsed.message)
      return
    }
    const msg = parsed.message

    if (session.phase === 'awaiting_hello') {
      if (msg.type !== 'hello') {
        this.strike(session, 'handshake_required', 'hello required before other messages', msg.id)
        return
      }
      const negotiated = negotiateProtocolVersion(msg.supportedVersions)
      if (negotiated == null) {
        this.sendImmediate(session, {
          v: LOCAL_CONTROL_PROTOCOL_VERSION,
          type: 'hello_reject',
          id: msg.id,
          code: 'unsupported_version',
          message: 'No overlapping protocol version',
          supportedVersions: LOCAL_CONTROL_SUPPORTED_PROTOCOL_VERSIONS
        })
        this.closeSession(session)
        return
      }
      session.phase = 'ready'
      this.enqueue(session, {
        v: negotiated,
        type: 'hello_ok',
        id: msg.id,
        protocolVersion: negotiated,
        registryVersion: PRODUCTION_CONTROL_REGISTRY_VERSION,
        auth: resolveLocalControlAuthMode(this.settings.bindMode),
        bindMode: this.settings.bindMode
      })
      return
    }

    if (session.phase !== 'ready') return

    switch (msg.type) {
      case 'hello':
        this.strike(session, 'already_handshaken', 'hello already completed', msg.id)
        return
      case 'ping':
        this.enqueue(session, {
          v: LOCAL_CONTROL_PROTOCOL_VERSION,
          type: 'pong',
          id: msg.id
        })
        return
      case 'auth': {
        if (localControlAllowsCommands(this.settings.bindMode)) {
          this.enqueue(session, {
            v: LOCAL_CONTROL_PROTOCOL_VERSION,
            type: 'auth_ok',
            id: msg.id
          })
        } else {
          this.enqueue(session, {
            v: LOCAL_CONTROL_PROTOCOL_VERSION,
            type: 'auth_required',
            id: msg.id,
            message: 'LAN pairing required (VRS-232)'
          })
        }
        return
      }
      case 'command': {
        if (!localControlAllowsCommands(this.settings.bindMode)) {
          this.enqueue(session, {
            v: LOCAL_CONTROL_PROTOCOL_VERSION,
            type: 'auth_required',
            id: msg.id,
            message: 'LAN pairing required before commands'
          })
          return
        }
        const targetKind = (msg.target?.kind ?? 'none') as ProductionTargetKind
        const result = executeLocalControlCommand({
          commandId: msg.commandId,
          params: msg.params ?? {},
          target: {
            kind: targetKind,
            id: msg.target?.id ?? null
          },
          idempotencyKey: msg.idempotencyKey ?? null,
          correlationId: msg.correlationId ?? msg.id,
          source: 'local_api',
          issuedAtMs: Date.now(),
          cancelTokenId: msg.cancelTokenId ?? null
        })
        this.enqueue(session, {
          v: LOCAL_CONTROL_PROTOCOL_VERSION,
          type: 'command_result',
          id: msg.id,
          result
        })
        return
      }
      case 'query': {
        if (!localControlAllowsCommands(this.settings.bindMode)) {
          this.enqueue(session, {
            v: LOCAL_CONTROL_PROTOCOL_VERSION,
            type: 'auth_required',
            id: msg.id,
            message: 'LAN pairing required before queries'
          })
          return
        }
        const query = executeLocalControlQuery(msg.queryId)
        if (!query.ok) {
          this.enqueue(session, {
            v: LOCAL_CONTROL_PROTOCOL_VERSION,
            type: 'command_result',
            id: msg.id,
            result: query.result
          })
          return
        }
        this.enqueue(session, {
          v: LOCAL_CONTROL_PROTOCOL_VERSION,
          type: 'query_result',
          id: msg.id,
          queryId: msg.queryId,
          values: query.values
        })
        return
      }
      case 'subscribe': {
        if (!localControlAllowsCommands(this.settings.bindMode)) {
          this.enqueue(session, {
            v: LOCAL_CONTROL_PROTOCOL_VERSION,
            type: 'auth_required',
            id: msg.id,
            message: 'LAN pairing required before subscriptions'
          })
          return
        }
        for (const eventId of msg.eventIds) {
          session.subscriptions.add(eventId)
        }
        if (msg.wantSnapshot !== false) {
          this.sendSnapshot(session, msg.id)
        }
        return
      }
      case 'unsubscribe': {
        if (!localControlAllowsCommands(this.settings.bindMode)) {
          this.enqueue(session, {
            v: LOCAL_CONTROL_PROTOCOL_VERSION,
            type: 'auth_required',
            id: msg.id,
            message: 'LAN pairing required before subscriptions'
          })
          return
        }
        if (msg.eventIds == null || msg.eventIds.length === 0) {
          session.subscriptions.clear()
        } else {
          for (const eventId of msg.eventIds) {
            session.subscriptions.delete(eventId)
          }
        }
        return
      }
      default:
        this.strike(session, 'unknown_type', 'Unsupported message type')
    }
  }

  private sendSnapshot(session: ClientSession, id?: string): void {
    const registry = getLocalControlRegistry()
    const feedback = deriveProductionFeedback(registry.events, getProductionStateSnapshot())
    const values: Record<string, string | number | boolean | null> = {}
    for (const entry of feedback) {
      if (session.subscriptions.has(entry.eventId)) {
        values[entry.eventId] = entry.value
      }
    }
    session.seq += 1
    this.enqueue(session, {
      v: LOCAL_CONTROL_PROTOCOL_VERSION,
      type: 'snapshot',
      id,
      seq: session.seq,
      values
    })
  }
}

let singleton: LocalControlService | null = null

export function getLocalControlService(): LocalControlService {
  if (!singleton) singleton = new LocalControlService()
  return singleton
}

export function resetLocalControlServiceForTests(): void {
  if (singleton) {
    singleton.stop()
    singleton = null
  }
}

export async function resetLocalControlServiceForTestsAsync(): Promise<void> {
  if (singleton) {
    await singleton.stopAsync()
    singleton = null
  }
}
