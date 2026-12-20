import { browserStageValues, remotePage, remoteScript } from './browserStage'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'http'
import { networkInterfaces } from 'os'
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
  requiredScopeForCommand,
  requiredScopeForQuery,
  type LocalControlPermissionScope,
  type LocalControlServerMessage,
  type LocalControlSettings
} from '../../shared/localControl'
import { PRODUCTION_CONTROL_REGISTRY_VERSION } from '../../shared/productionControl/types'
import { deriveProductionFeedback, getProductionCommand } from '../../shared/productionControl'
import { localControlSessionMay, resolveLocalControlAuthMode } from './auth'
import {
  executeLocalControlCommandAsync,
  executeLocalControlQuery,
  getEnrichedProductionStateSnapshot,
  getLocalControlRegistry
} from './commandBridge'
import type { ProductionTargetKind } from '../../shared/productionControl/types'
import { getProductionStateSnapshot } from './stateProvider'
import { getLocalControlSecurityRuntime } from './securityRuntime'
import type { LocalControlAuditEntry } from './auditLog'
import type { PublicLocalControlClient } from './clientCredentialStore'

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
  clientId: string | null
  scopes: Set<LocalControlPermissionScope>
  expiresAtMs: number | null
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

  // Keep the entire close/rebind operation atomic across rapid settings changes.
  private lifecycle = Promise.resolve()

  private enqueueLifecycle<T>(operation: () => Promise<T>): Promise<T> {
    const pending = this.lifecycle.then(operation)
    this.lifecycle = pending.then(
      () => undefined,
      () => undefined
    )
    return pending
  }

  getStatus(): LocalControlServiceStatus {
    return {
      settings: this.settings,
      listening: this.server != null && this.server.listening,
      host: localControlBindHost(this.settings.bindMode),
      port: this.settings.port,
      activeConnections: this.sessions.size
    }
  }

  applySettings(raw: unknown): Promise<LocalControlServiceStatus> {
    const next = normalizeLocalControlSettings(raw)
    return this.enqueueLifecycle(() => this.reconfigure(next))
  }

  private async reconfigure(next: LocalControlSettings): Promise<LocalControlServiceStatus> {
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
    await this.closeListener()
    if (this.settings.enabled) {
      await this.openListener()
    }
    return this.getStatus()
  }

  /** Sync helper for app lifecycle — fire and forget listen. Prefer applySettings in tests. */
  applySettingsSync(raw: unknown): void {
    void this.applySettings(raw).catch((error) =>
      console.error('Local control could not start', error)
    )
  }

  startAsync(): Promise<void> {
    return this.enqueueLifecycle(() => this.openListener())
  }

  private async openListener(): Promise<void> {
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
      if (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host) {
        socket.destroy()
        return
      }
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

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(this.settings.port, host, () => resolve())
    })
    this.server = server
    this.wss = wss
  }

  start(): void {
    void this.startAsync().catch((error) => console.error('Local control could not start', error))
  }

  stopAsync(): Promise<void> {
    return this.enqueueLifecycle(() => this.closeListener())
  }

  private async closeListener(): Promise<void> {
    this.cancelPairing()
    this.stopping = true
    for (const session of [...this.sessions]) {
      this.closeSession(session)
    }
    this.sessions.clear()
    const wss = this.wss
    const server = this.server
    this.wss = null
    this.server = null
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

  dropSessionsForClient(clientId: string): number {
    let dropped = 0
    for (const session of [...this.sessions]) {
      if (session.clientId === clientId) {
        this.closeSession(session)
        dropped += 1
      }
    }
    return dropped
  }

  dropAllAuthenticatedSessions(): number {
    let dropped = 0
    for (const session of [...this.sessions]) {
      if (session.clientId != null) {
        this.closeSession(session)
        dropped += 1
      }
    }
    return dropped
  }

  getConnectionInventory(): Array<{
    clientId: string | null
    scopes: LocalControlPermissionScope[]
    authenticated: boolean
  }> {
    return [...this.sessions].map((session) => ({
      clientId: session.clientId,
      scopes: [...session.scopes],
      authenticated: session.clientId != null
    }))
  }

  getLanExposureInfo(): {
    bindMode: LocalControlSettings['bindMode']
    host: string
    port: number
    addresses: string[]
    firewallGuidance: string
    acknowledgedAtMs: number | null
  } {
    const addresses: string[] = []
    const ifaces = networkInterfaces()
    for (const list of Object.values(ifaces)) {
      if (!list) continue
      for (const entry of list) {
        if (entry.internal) continue
        const family = String(entry.family)
        if (family === 'IPv4' || family === '4') {
          addresses.push(entry.address)
        }
      }
    }
    return {
      bindMode: this.settings.bindMode,
      host: localControlBindHost(this.settings.bindMode),
      port: this.settings.port,
      addresses: addresses.length > 0 ? addresses : ['127.0.0.1'],
      firewallGuidance:
        'Allow inbound TCP to the VersAI local-control port only from trusted operator devices. Prefer loopback when Companion runs on this machine. Disable LAN when finished.',
      acknowledgedAtMs: this.settings.lanExposureAcknowledgedAtMs
    }
  }

  async startPairing(input: {
    scopes: readonly LocalControlPermissionScope[]
    ttlMs?: number
    displayNameHint?: string
    credentialExpiresAtMs?: number | null
  }): Promise<{ code: string; expiresAtMs: number; scopes: LocalControlPermissionScope[] }> {
    if (!this.server?.listening || this.stopping || !this.settings.enabled) {
      throw new Error('Enable local control before pairing a controller.')
    }
    return getLocalControlSecurityRuntime().pairing.startPairing(input)
  }

  cancelPairing(): void {
    getLocalControlSecurityRuntime().pairing.cancelPairing()
  }

  async listClients(): Promise<PublicLocalControlClient[]> {
    return getLocalControlSecurityRuntime().credentials.listPublicClients()
  }

  async revokeClient(clientId: string): Promise<boolean> {
    const ok = await getLocalControlSecurityRuntime().credentials.revokeClient(clientId)
    if (ok) {
      this.dropSessionsForClient(clientId)
      await getLocalControlSecurityRuntime().audit.append({
        clientId,
        kind: 'revoke',
        resultCode: 'ok',
        targetIdPresent: false
      })
    }
    return ok
  }

  async revokeAllClients(): Promise<number> {
    this.cancelPairing()
    const count = await getLocalControlSecurityRuntime().credentials.revokeAll()
    this.dropAllAuthenticatedSessions()
    await getLocalControlSecurityRuntime().audit.append({
      clientId: null,
      kind: 'revoke_all',
      resultCode: 'ok',
      targetIdPresent: false
    })
    return count
  }

  async getAudit(limit = 100): Promise<LocalControlAuditEntry[]> {
    return getLocalControlSecurityRuntime().audit.list(limit)
  }

  private sessionMay(session: ClientSession, required: LocalControlPermissionScope): boolean {
    const clockNow = getLocalControlSecurityRuntime().currentTimeMs()
    const ok = localControlSessionMay({ ...session, nowMs: clockNow }, required)
    if (
      !ok &&
      session.clientId != null &&
      session.expiresAtMs != null &&
      clockNow >= session.expiresAtMs
    ) {
      session.clientId = null
      session.scopes.clear()
      session.expiresAtMs = null
    }
    return ok
  }

  private handleHttp(req: IncomingMessage, res: ServerResponse): void {
    const host = localControlBindHost(this.settings.bindMode)
    const url = new URL(req.url ?? '/', `http://${host}`)
    if (req.method !== 'GET') {
      res.writeHead(405, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'method_not_allowed' }))
      return
    }
    if (url.pathname === '/stage' || url.pathname === '/stage.js') {
      const js = url.pathname === '/stage.js'
      res.writeHead(200, {
        'Content-Type': js ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Security-Policy':
          "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        'X-Content-Type-Options': 'nosniff'
      })
      res.end(js ? remoteScript : remotePage)
      return
    }
    if (url.pathname === '/health') {
      const body = buildLocalControlHealth({
        settings: this.settings,
        listening: this.server != null,
        activeConnections: this.sessions.size,
        auth: resolveLocalControlAuthMode(this.settings.bindMode),
        command: this.settings.enabled && this.server != null ? 'degraded' : 'unavailable',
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
      strikeCount: 0,
      clientId: null,
      scopes: new Set(),
      expiresAtMs: null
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
      case 'pair': {
        const security = getLocalControlSecurityRuntime()
        const redeemed = await security.pairing.redeem({
          code: msg.code,
          clientName: msg.clientName
        })
        if (!redeemed.ok) {
          await security.audit.append({
            clientId: null,
            kind: 'pair',
            resultCode: redeemed.reason,
            targetIdPresent: false
          })
          this.enqueue(session, {
            v: LOCAL_CONTROL_PROTOCOL_VERSION,
            type: 'pair_denied',
            id: msg.id,
            code: redeemed.reason,
            message:
              redeemed.reason === 'locked'
                ? 'Too many pairing attempts; try again later'
                : 'Pairing code invalid or expired'
          })
          return
        }
        await security.audit.append({
          clientId: redeemed.clientId,
          kind: 'pair',
          resultCode: 'ok',
          targetIdPresent: false,
          scopes: redeemed.scopes
        })
        this.enqueue(session, {
          v: LOCAL_CONTROL_PROTOCOL_VERSION,
          type: 'pair_ok',
          id: msg.id,
          clientId: redeemed.clientId,
          token: redeemed.token,
          scopes: redeemed.scopes,
          expiresAtMs: redeemed.expiresAtMs
        })
        return
      }
      case 'auth': {
        const security = getLocalControlSecurityRuntime()
        const token = msg.token
        if (!token) {
          this.enqueue(session, {
            v: LOCAL_CONTROL_PROTOCOL_VERSION,
            type: 'auth_required',
            id: msg.id,
            message: 'Bearer token required'
          })
          return
        }
        const verified = await security.credentials.verifyToken(token)
        if (!verified.ok) {
          await security.audit.append({
            clientId: null,
            kind: 'auth',
            resultCode: verified.reason,
            targetIdPresent: false
          })
          this.enqueue(session, {
            v: LOCAL_CONTROL_PROTOCOL_VERSION,
            type: 'auth_denied',
            id: msg.id,
            message: 'Authentication failed'
          })
          return
        }
        session.clientId = verified.record.clientId
        session.scopes = new Set(verified.record.scopes)
        session.expiresAtMs = verified.record.expiresAtMs
        await security.audit.append({
          clientId: verified.record.clientId,
          kind: 'auth',
          resultCode: 'ok',
          targetIdPresent: false,
          scopes: verified.record.scopes
        })
        this.enqueue(session, {
          v: LOCAL_CONTROL_PROTOCOL_VERSION,
          type: 'auth_ok',
          id: msg.id,
          clientId: verified.record.clientId,
          scopes: [...verified.record.scopes],
          expiresAtMs: verified.record.expiresAtMs
        })
        return
      }
      case 'command': {
        const registry = getLocalControlRegistry()
        const definition = getProductionCommand(registry, msg.commandId)
        const required = definition
          ? requiredScopeForCommand(definition)
          : ('presentation' as LocalControlPermissionScope)
        const navigation =
          (msg.commandId === 'live.next' || msg.commandId === 'live.previous') &&
          this.sessionMay(session, 'slide_navigation')
        const directing =
          ['live.blackout', 'live.clear', 'live.freeze'].includes(msg.commandId) &&
          this.sessionMay(session, 'browser_director')
        if (!directing && !navigation && !this.sessionMay(session, required)) {
          this.enqueue(session, {
            v: LOCAL_CONTROL_PROTOCOL_VERSION,
            type: 'auth_required',
            id: msg.id,
            message: session.clientId
              ? `Missing scope ${required}`
              : 'Authentication required before commands'
          })
          await getLocalControlSecurityRuntime().audit.append({
            clientId: session.clientId,
            kind: 'command',
            commandId: msg.commandId,
            correlationId: msg.correlationId ?? msg.id,
            resultCode: session.clientId ? 'scope_denied' : 'auth_required',
            targetKind: msg.target?.kind,
            targetIdPresent: msg.target?.id != null
          })
          return
        }
        const targetKind = (msg.target?.kind ?? 'none') as ProductionTargetKind
        const result = await executeLocalControlCommandAsync({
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
        await getLocalControlSecurityRuntime().audit.append({
          clientId: session.clientId,
          kind: 'command',
          commandId: msg.commandId,
          correlationId: msg.correlationId ?? msg.id,
          resultCode: result.ok ? 'ok' : result.code,
          targetKind,
          targetIdPresent: msg.target?.id != null,
          serviceTimeUs: getProductionStateSnapshot().serviceTimeUs ?? null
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
        if (msg.queryId === 'stage.current' && this.sessionMay(session, 'browser_stage')) {
          this.enqueue(session, {
            v: LOCAL_CONTROL_PROTOCOL_VERSION,
            type: 'query_result',
            id: msg.id,
            queryId: msg.queryId,
            values: browserStageValues(msg.params)
          })
          return
        }
        if (
          msg.queryId === 'stage.current' ||
          !this.sessionMay(session, requiredScopeForQuery(msg.queryId))
        ) {
          this.enqueue(session, {
            v: LOCAL_CONTROL_PROTOCOL_VERSION,
            type: 'auth_required',
            id: msg.id,
            message: session.clientId
              ? 'Missing scope observe'
              : 'Authentication required before queries'
          })
          await getLocalControlSecurityRuntime().audit.append({
            clientId: session.clientId,
            kind: 'query',
            commandId: msg.queryId,
            resultCode: session.clientId ? 'scope_denied' : 'auth_required',
            targetIdPresent: false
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
        await getLocalControlSecurityRuntime().audit.append({
          clientId: session.clientId,
          kind: 'query',
          commandId: msg.queryId,
          resultCode: 'ok',
          targetIdPresent: false
        })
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
        if (!this.sessionMay(session, 'observe')) {
          this.enqueue(session, {
            v: LOCAL_CONTROL_PROTOCOL_VERSION,
            type: 'auth_required',
            id: msg.id,
            message: session.clientId
              ? 'Missing scope observe'
              : 'Authentication required before subscriptions'
          })
          return
        }
        for (const eventId of msg.eventIds) {
          session.subscriptions.add(eventId)
        }
        await getLocalControlSecurityRuntime().audit.append({
          clientId: session.clientId,
          kind: 'subscribe',
          resultCode: 'ok',
          targetIdPresent: false
        })
        if (msg.wantSnapshot !== false) {
          this.sendSnapshot(session, msg.id)
        }
        return
      }
      case 'unsubscribe': {
        if (!this.sessionMay(session, 'observe')) {
          this.enqueue(session, {
            v: LOCAL_CONTROL_PROTOCOL_VERSION,
            type: 'auth_required',
            id: msg.id,
            message: 'Authentication required before subscriptions'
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
    const feedback = deriveProductionFeedback(registry.events, getEnrichedProductionStateSnapshot())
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
