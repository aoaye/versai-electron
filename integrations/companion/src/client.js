/**
 * VersAI local-control WebSocket client used by the Companion module (VRS-233).
 * Stream Deck is supported only through Companion — not a native Elgato plugin.
 */

const fs = require('node:fs')
const path = require('node:path')

const MANIFEST = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'manifest.v1.json'), 'utf8'))

function loadWs() {
  try {
    return require('ws')
  } catch {
    throw new Error('Install companion package dependencies (ws) to open a live connection')
  }
}

function nextId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
}

class VersaiLocalControlClient {
  constructor(options = {}) {
    this.host = options.host || '127.0.0.1'
    this.port = options.port || MANIFEST.defaultPort
    this.token = options.token || null
    this.pairingCode = options.pairingCode || null
    this.clientName = options.clientName || 'companion'
    this.ws = null
    this._WebSocket = null
    this.variables = Object.create(null)
    this._pending = new Map()
    this._feedbackHandlers = new Set()
    this._commandFromFeedback = false
  }

  get manifest() {
    return MANIFEST
  }

  connect() {
    const WebSocket = loadWs()
    this._WebSocket = WebSocket
    return new Promise((resolve, reject) => {
      const url = `ws://${this.host}:${this.port}${MANIFEST.wsPath}`
      const ws = new WebSocket(url)
      this.ws = ws
      ws.once('open', () => {
        void this._handshake().then(resolve).catch(reject)
      })
      ws.once('error', reject)
      ws.on('message', (data) => this._onMessage(data))
    })
  }

  close() {
    if (this.ws) {
      try {
        this.ws.close()
      } catch {
        // ignore
      }
      this.ws = null
    }
  }

  onFeedback(handler) {
    this._feedbackHandlers.add(handler)
    return () => this._feedbackHandlers.delete(handler)
  }

  /**
   * Apply authoritative snapshot/event values to variables.
   * MUST NOT enqueue commands — prevents feedback loops after reconnect.
   */
  applyAuthoritativeState(values) {
    if (!values || typeof values !== 'object') return
    this._commandFromFeedback = true
    try {
      for (const [eventId, value] of Object.entries(values)) {
        const feedback = MANIFEST.feedbacks.find((f) => f.eventId === eventId)
        if (!feedback) continue
        this.variables[feedback.variableId] = value
      }
      for (const handler of this._feedbackHandlers) {
        handler({ ...this.variables }, { source: 'authoritative' })
      }
    } finally {
      this._commandFromFeedback = false
    }
  }

  async sendCommand(commandId, options = {}) {
    if (this._commandFromFeedback) {
      throw new Error('Refusing to send command from feedback handler (loop prevention)')
    }
    const action = MANIFEST.actions.find((a) => a.commandId === commandId || a.id === commandId)
    if (!action) {
      return {
        ok: false,
        code: 'unknown_command',
        message: `No Companion mapping for ${commandId}`
      }
    }
    if (
      action.defaultTargetKind !== 'none' &&
      (options.targetId == null || options.targetId === '')
    ) {
      return {
        ok: false,
        code: 'unavailable_target',
        message: `Target required for ${action.id}; refusing fallback`
      }
    }
    const id = nextId('cmd')
    const payload = {
      v: MANIFEST.protocolVersion,
      type: 'command',
      id,
      commandId: action.commandId,
      target: {
        kind: options.targetKind || action.defaultTargetKind,
        id: options.targetId ?? null
      },
      params: options.params || {},
      idempotencyKey: options.idempotencyKey ?? null,
      correlationId: options.correlationId || id
    }
    const result = await this._request(payload)
    return result.result || result
  }

  async subscribeAll() {
    const id = nextId('sub')
    this._send({
      v: MANIFEST.protocolVersion,
      type: 'subscribe',
      id,
      eventIds: MANIFEST.feedbacks.map((f) => f.eventId),
      wantSnapshot: true
    })
    const snap = await this._waitType('snapshot')
    if (snap.values) this.applyAuthoritativeState(snap.values)
    return snap
  }

  async reconnect() {
    this.close()
    await this.connect()
    return this.subscribeAll()
  }

  _send(obj) {
    const WebSocket = this._WebSocket || loadWs()
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('WebSocket not open')
    }
    this.ws.send(JSON.stringify(obj))
  }

  _onMessage(data) {
    let msg
    try {
      msg = JSON.parse(String(data))
    } catch {
      return
    }
    if (msg.type === 'event' && msg.eventId) {
      this.applyAuthoritativeState({ [msg.eventId]: msg.value })
      return
    }
    if (msg.type === 'snapshot' && msg.values) {
      this.applyAuthoritativeState(msg.values)
    }
    if (msg.id && this._pending.has(msg.id)) {
      const { resolve } = this._pending.get(msg.id)
      this._pending.delete(msg.id)
      resolve(msg)
      return
    }
    if (msg.type && this._pending.has(`type:${msg.type}`)) {
      const { resolve } = this._pending.get(`type:${msg.type}`)
      this._pending.delete(`type:${msg.type}`)
      resolve(msg)
    }
  }

  _waitType(type) {
    return new Promise((resolve, reject) => {
      const key = `type:${type}`
      const timer = setTimeout(() => {
        this._pending.delete(key)
        reject(new Error(`timeout waiting for ${type}`))
      }, 5000)
      this._pending.set(key, {
        resolve: (msg) => {
          clearTimeout(timer)
          resolve(msg)
        }
      })
    })
  }

  _request(payload) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this._pending.delete(payload.id)
        reject(new Error(`timeout waiting for response to ${payload.id}`))
      }, 5000)
      this._pending.set(payload.id, {
        resolve: (msg) => {
          clearTimeout(timer)
          resolve(msg)
        }
      })
      this._send(payload)
    })
  }

  async _handshake() {
    const helloId = nextId('hello')
    this._send({
      v: MANIFEST.protocolVersion,
      type: 'hello',
      id: helloId,
      supportedVersions: [MANIFEST.protocolVersion],
      clientName: this.clientName
    })
    await this._waitType('hello_ok')

    if (this.pairingCode) {
      const pairId = nextId('pair')
      this._send({
        v: MANIFEST.protocolVersion,
        type: 'pair',
        id: pairId,
        code: this.pairingCode,
        clientName: this.clientName
      })
      const pairOk = await this._waitType('pair_ok')
      this.token = pairOk.token
    }

    if (!this.token) {
      throw new Error('token or pairingCode required')
    }

    const authId = nextId('auth')
    this._send({
      v: MANIFEST.protocolVersion,
      type: 'auth',
      id: authId,
      token: this.token
    })
    await this._waitType('auth_ok')
  }
}

module.exports = {
  MANIFEST,
  VersaiLocalControlClient,
  buildActionList: () => MANIFEST.actions,
  buildFeedbackList: () => MANIFEST.feedbacks,
  buildPresetList: () => MANIFEST.presets,
  streamDeckNativePluginClaimed: () => MANIFEST.streamDeckNativePlugin === true
}
