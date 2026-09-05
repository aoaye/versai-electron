/**
 * Lighting control service (VRS-235): looks, arming, test, fail-safe, rate bounds.
 */

import { randomUUID } from 'node:crypto'
import {
  blendBuffers,
  channelsToBuffer,
  detectCrossProtocolUniverseAmbiguity,
  emptyLightingControlProfile,
  isLightingPlatformProductionClaimed,
  LIGHTING_MAX_HZ,
  LIGHTING_TEST_MAX_MS,
  validateEndpoint,
  validateLook,
  type LightingControlProfile,
  type LightingEndpoint,
  type LightingLook,
  type LightingPhase,
  type LightingRuntimeStatus
} from '../../shared/lightingControl'
import { productionFailure } from '../../shared/productionControl/results'
import { successFromDomainAction } from '../../shared/productionControl/results'
import type {
  ProductionCommandDefinition,
  ProductionCommandRequest,
  ProductionCommandResult
} from '../../shared/productionControl'
import { getProductionStateSnapshot } from '../localControl/stateProvider'
import { createDefaultAdapters, type LightingOutputAdapter } from './adapters'
import { loadLightingControlProfile, saveLightingControlProfile } from './profileStore'

type RateState = { lastSentAtMs: number; sequence: number; lastBuffer: Uint8Array }

export class LightingControlService {
  private profile: LightingControlProfile = emptyLightingControlProfile()
  private loaded = false
  private settingsEnabled = false
  private persistEnabled = true
  private lastError: string | null = null
  private testActiveUntilMs: number | null = null
  private testTimer: ReturnType<typeof setTimeout> | null = null
  private readonly adapters: Record<LightingEndpoint['protocol'], LightingOutputAdapter>
  private readonly rate = new Map<string, RateState>()
  private readonly coalesceTimers = new Map<string, ReturnType<typeof setTimeout>>()
  private phaseOverride: LightingPhase | null = null
  private loadPromise: Promise<void> | null = null

  constructor(adapters?: Record<LightingEndpoint['protocol'], LightingOutputAdapter>) {
    this.adapters = adapters ?? createDefaultAdapters()
  }

  private async persist(): Promise<void> {
    if (!this.persistEnabled || !this.loaded) return
    await saveLightingControlProfile(this.profile)
  }

  async ensureLoaded(): Promise<void> {
    if (this.loaded) return
    if (!this.loadPromise) {
      this.loadPromise = (async () => {
        const loaded = await loadLightingControlProfile()
        // Sticky arm while disabled must not survive reload; reconnect does not auto-arm.
        this.profile = loaded.enabled === true ? loaded : { ...loaded, armed: false }
        this.loaded = true
      })().finally(() => {
        this.loadPromise = null
      })
    }
    await this.loadPromise
  }

  private requireLoaded(): void {
    if (!this.loaded) {
      throw new Error('Lighting profile not loaded yet')
    }
  }

  private clearCoalesceTimers(): void {
    for (const timer of this.coalesceTimers.values()) clearTimeout(timer)
    this.coalesceTimers.clear()
  }

  private isTestingNow(nowMs = Date.now()): boolean {
    return this.testActiveUntilMs != null && nowMs < this.testActiveUntilMs
  }

  private assertEnabledForArm(): void {
    if (!this.settingsEnabled || !this.profile.enabled) {
      throw new Error('Lighting must be enabled before arming')
    }
  }

  applySettingsEnabled(enabled: boolean): void {
    const next = enabled === true
    if (this.settingsEnabled === next) return
    this.settingsEnabled = next
    if (!next) {
      this.clearCoalesceTimers()
      if (this.profile.armed) {
        this.profile = { ...this.profile, armed: false }
        void this.persist()
      }
      void this.stopTestInternal({ releaseEvenIfDisabled: true })
    }
  }

  isSettingsEnabled(): boolean {
    return this.settingsEnabled
  }

  getProfile(): LightingControlProfile {
    return this.profile
  }

  getStatus(): LightingRuntimeStatus {
    const productionClaimed = isLightingPlatformProductionClaimed()
    const adapterNotes: string[] = []
    if (!productionClaimed) {
      adapterNotes.push(
        'Production UDP send is unclaimed until sustained NIC matrix PASS — loopback only'
      )
    }
    adapterNotes.push('Direct DMX adapter is unsupported pending hardware validation')

    let phase: LightingPhase = 'disabled'
    if (this.phaseOverride) phase = this.phaseOverride
    else if (!this.settingsEnabled || !this.profile.enabled) phase = 'disabled'
    else if (this.isTestingNow()) phase = 'testing'
    else if (!this.profile.armed) phase = 'disarmed'
    else if (this.lastError) phase = 'degraded'
    else phase = 'armed'

    return {
      phase,
      armed: this.profile.armed,
      enabled: this.settingsEnabled && this.profile.enabled,
      lastError: this.lastError,
      testActiveUntilMs: this.testActiveUntilMs,
      productionClaimed,
      adapterNotes
    }
  }

  /** Snapshot fields for VRS-230 feedback derivation. */
  getStatusContribution(): {
    lightingArmed: boolean
    lightingPhase: string
    lightingLastError: string | null
  } {
    const s = this.getStatus()
    return {
      lightingArmed: s.armed,
      lightingPhase: s.phase,
      lightingLastError: s.lastError
    }
  }

  replaceProfileForTests(profile: LightingControlProfile): void {
    this.profile = profile
    this.loaded = true
    this.persistEnabled = false
  }

  /** Import seam (VRS-237) — replace profile disarmed and persist. */
  async replaceProfileFromImport(profile: LightingControlProfile): Promise<LightingControlProfile> {
    await this.ensureLoaded()
    this.clearCoalesceTimers()
    await this.stopTestInternal({ releaseEvenIfDisabled: true })
    this.profile = {
      ...profile,
      armed: false
    }
    this.lastError = null
    this.phaseOverride = null
    await this.persist()
    return this.profile
  }

  async setProfileEnabled(enabled: boolean): Promise<LightingControlProfile> {
    await this.ensureLoaded()
    const next = enabled === true
    if (!next) {
      this.clearCoalesceTimers()
      this.profile = { ...this.profile, enabled: false, armed: false }
      await this.stopTestInternal({ releaseEvenIfDisabled: true })
    } else {
      this.profile = { ...this.profile, enabled: true }
    }
    await this.persist()
    return this.profile
  }

  async setArmed(armed: boolean): Promise<LightingControlProfile> {
    await this.ensureLoaded()
    if (armed) {
      this.assertEnabledForArm()
      this.profile = { ...this.profile, armed: true }
    } else {
      this.clearCoalesceTimers()
      this.profile = { ...this.profile, armed: false }
      await this.stopTestInternal({ releaseEvenIfDisabled: true })
    }
    await this.persist()
    return this.profile
  }

  async setFailSafe(failSafe: 'hold' | 'release'): Promise<LightingControlProfile> {
    await this.ensureLoaded()
    this.profile = { ...this.profile, failSafe }
    await this.persist()
    return this.profile
  }

  async upsertEndpoint(endpoint: LightingEndpoint): Promise<LightingControlProfile> {
    await this.ensureLoaded()
    const err = validateEndpoint(endpoint)
    if (err) throw new Error(err.message)
    const next = [
      ...this.profile.endpoints.filter((e) => e.endpointId !== endpoint.endpointId),
      endpoint
    ]
    const amb = detectCrossProtocolUniverseAmbiguity(next)
    if (amb) throw new Error(amb.message)
    this.profile = { ...this.profile, endpoints: next }
    await this.persist()
    return this.profile
  }

  async removeEndpoint(endpointId: string): Promise<LightingControlProfile> {
    await this.ensureLoaded()
    this.profile = {
      ...this.profile,
      endpoints: this.profile.endpoints.filter((e) => e.endpointId !== endpointId),
      looks: this.profile.looks.map((l) => ({
        ...l,
        patches: l.patches.filter((p) => p.endpointId !== endpointId)
      }))
    }
    await this.persist()
    return this.profile
  }

  async upsertLook(look: LightingLook): Promise<LightingControlProfile> {
    await this.ensureLoaded()
    const err = validateLook(look, this.profile.endpoints)
    if (err) throw new Error(err.message)
    const next = [...this.profile.looks.filter((l) => l.lookId !== look.lookId), look]
    this.profile = { ...this.profile, looks: next }
    await this.persist()
    return this.profile
  }

  async removeLook(lookId: string): Promise<LightingControlProfile> {
    await this.ensureLoaded()
    this.profile = {
      ...this.profile,
      looks: this.profile.looks.filter((l) => l.lookId !== lookId)
    }
    await this.persist()
    return this.profile
  }

  /** Preview without UDP — returns resolved buffers. */
  previewLook(lookId: string):
    | {
        ok: true
        frames: Array<{ endpointId: string; dmx: number[] }>
      }
    | { ok: false; code: string; message: string } {
    const look = this.profile.looks.find((l) => l.lookId === lookId)
    if (!look) return { ok: false, code: 'look_missing', message: `Unknown look ${lookId}` }
    const frames = look.patches.map((p) => ({
      endpointId: p.endpointId,
      dmx: Array.from(channelsToBuffer(p.channels))
    }))
    return { ok: true, frames }
  }

  async startTest(input: {
    lookId: string
    confirmed: boolean
    durationMs?: number
    nowMs?: number
  }): Promise<LightingControlProfile> {
    await this.ensureLoaded()
    this.startTestSync(input)
    return this.profile
  }

  async stopTest(): Promise<LightingControlProfile> {
    await this.stopTestInternal({ releaseEvenIfDisabled: true })
    return this.profile
  }

  private async stopTestInternal(opts?: { releaseEvenIfDisabled?: boolean }): Promise<void> {
    if (this.testTimer) {
      clearTimeout(this.testTimer)
      this.testTimer = null
    }
    this.testActiveUntilMs = null
    if (this.profile.failSafe === 'release') {
      await this.blackoutInternal({
        force: true,
        allowWhenDisabled: opts?.releaseEvenIfDisabled === true
      })
    }
  }

  executeValidated(
    request: ProductionCommandRequest,
    definition: ProductionCommandDefinition
  ): ProductionCommandResult {
    const nowMs = Date.now()
    try {
      this.requireLoaded()
      const detail = this.dispatchSync(request, nowMs)
      const result = successFromDomainAction({
        commandId: request.commandId,
        correlationId: request.correlationId,
        idempotencyKey: request.idempotencyKey,
        domainAction: definition.domainAction,
        detail,
        completedAtMs: nowMs
      })
      return result
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      this.lastError = message
      this.phaseOverride = message.includes('not loaded') ? this.phaseOverride : 'failed'
      return productionFailure({
        commandId: request.commandId,
        correlationId: request.correlationId,
        idempotencyKey: request.idempotencyKey,
        kind: message.includes('not loaded') ? 'state' : 'internal',
        code: message.includes('not loaded') ? 'lighting_not_ready' : 'lighting_execute_failed',
        message,
        completedAtMs: nowMs
      })
    }
  }

  private dispatchSync(request: ProductionCommandRequest, nowMs: number): string {
    switch (request.commandId) {
      case 'lighting.arm':
        this.assertEnabledForArm()
        this.profile = { ...this.profile, armed: true }
        void this.persist()
        return 'armed'
      case 'lighting.disarm':
        this.clearCoalesceTimers()
        this.profile = { ...this.profile, armed: false }
        if (this.testActiveUntilMs != null) {
          void this.stopTestInternal({ releaseEvenIfDisabled: true })
        }
        void this.persist()
        return 'disarmed'
      case 'lighting.apply_look': {
        const lookId = String(request.params.lookId ?? '')
        const r = this.applyLookInternalSync(lookId, { force: false, nowMs })
        if (!r.ok) throw new Error(r.message)
        return `applied:${lookId}`
      }
      case 'lighting.blackout': {
        const r = this.blackoutInternalSync({ force: false, nowMs })
        if (!r.ok) throw new Error(r.message)
        return 'blackout'
      }
      case 'lighting.release': {
        this.clearCoalesceTimers()
        const r = this.blackoutInternalSync({
          force: true,
          nowMs,
          allowWhenDisabled: true
        })
        if (!r.ok) throw new Error(r.message)
        this.profile = { ...this.profile, armed: false }
        void this.persist()
        return 'released'
      }
      case 'lighting.test': {
        const lookId = String(request.params.lookId ?? '')
        const confirmed = request.params.confirmed === true
        this.startTestSync({
          lookId,
          confirmed,
          durationMs:
            typeof request.params.durationMs === 'number' ? request.params.durationMs : 10_000,
          nowMs
        })
        return `test:${lookId}`
      }
      default:
        throw new Error(`Unhandled lighting command ${request.commandId}`)
    }
  }

  /** Synchronous test start used by VRS-230 command path (must fail closed). */
  startTestSync(input: {
    lookId: string
    confirmed: boolean
    durationMs?: number
    nowMs?: number
  }): void {
    this.requireLoaded()
    if (!input.confirmed) throw new Error('Test output requires explicit confirmation')
    const now = input.nowMs ?? Date.now()
    const snapshot = getProductionStateSnapshot()
    if (snapshot.outputMode === 'live' && !this.profile.armed) {
      throw new Error('Test output unavailable during Live unless lighting is armed')
    }
    if (!this.settingsEnabled || !this.profile.enabled) {
      throw new Error('Lighting control is disabled')
    }
    const duration = Math.min(LIGHTING_TEST_MAX_MS, Math.max(1000, input.durationMs ?? 10_000))
    this.testActiveUntilMs = now + duration
    if (this.testTimer) clearTimeout(this.testTimer)
    this.testTimer = setTimeout(() => {
      void this.stopTestInternal({ releaseEvenIfDisabled: true })
    }, duration)
    const result = this.applyLookInternalSync(input.lookId, { force: true, nowMs: now })
    if (!result.ok) throw new Error(result.message)
  }

  private assertCanSend(
    force: boolean,
    opts?: { allowWhenDisabled?: boolean }
  ): { ok: true } | { ok: false; message: string } {
    const allowDisabled = opts?.allowWhenDisabled === true
    if ((!this.settingsEnabled || !this.profile.enabled) && !allowDisabled) {
      return { ok: false, message: 'Lighting control is disabled' }
    }
    const testing = this.isTestingNow()
    if (!force && !this.profile.armed && !testing) {
      return { ok: false, message: 'Lighting is disarmed' }
    }
    return { ok: true }
  }

  private applyLookInternalSync(
    lookId: string,
    opts: { force: boolean; nowMs: number }
  ): { ok: true } | { ok: false; message: string } {
    const gate = this.assertCanSend(opts.force)
    if (!gate.ok) return gate
    const look = this.profile.looks.find((l) => l.lookId === lookId)
    if (!look) return { ok: false, message: `Unknown look ${lookId}` }
    for (const patch of look.patches) {
      const endpoint = this.profile.endpoints.find((e) => e.endpointId === patch.endpointId)
      if (!endpoint) return { ok: false, message: `Missing endpoint ${patch.endpointId}` }
      const target = channelsToBuffer(patch.channels)
      const sent = this.sendEndpointSync(endpoint, target, opts.nowMs, patch.fadeMs)
      if (!sent.ok) return sent
    }
    this.lastError = null
    this.phaseOverride = null
    return { ok: true }
  }

  private blackoutInternalSync(opts: {
    force: boolean
    nowMs?: number
    allowWhenDisabled?: boolean
  }): { ok: true } | { ok: false; message: string } {
    const gate = this.assertCanSend(opts.force, {
      allowWhenDisabled: opts.allowWhenDisabled
    })
    if (!gate.ok) return gate
    const nowMs = opts.nowMs ?? Date.now()
    const zeros = new Uint8Array(512)
    for (const endpoint of this.profile.endpoints) {
      const sent = this.sendEndpointSync(endpoint, zeros, nowMs, 0, {
        forceEmit: opts.allowWhenDisabled === true
      })
      if (!sent.ok) {
        this.lastError = sent.message
        // Do not throw into presentation — record and continue.
      }
    }
    return { ok: true }
  }

  private async blackoutInternal(opts: {
    force: boolean
    allowWhenDisabled?: boolean
  }): Promise<{ ok: true } | { ok: false; message: string }> {
    return this.blackoutInternalSync(opts)
  }

  private sendEndpointSync(
    endpoint: LightingEndpoint,
    target: Uint8Array,
    nowMs: number,
    fadeMs: number,
    opts?: { forceEmit?: boolean }
  ): { ok: true } | { ok: false; message: string } {
    if (endpoint.protocol === 'dmx') {
      return {
        ok: false,
        message: 'Direct DMX is not production-validated'
      }
    }

    if (!isLightingPlatformProductionClaimed()) {
      const host = endpoint.host ?? ''
      const loopback = host === '127.0.0.1' || host === 'localhost' || host === '::1'
      if (!loopback) {
        return {
          ok: false,
          message:
            'Production lighting UDP is not claimed on this platform — use loopback or see lighting-verification.md'
        }
      }
    }

    const maxHz = Math.min(LIGHTING_MAX_HZ, Math.max(1, this.profile.maxHz))
    const minInterval = 1000 / maxHz
    let state = this.rate.get(endpoint.endpointId)
    if (!state) {
      state = { lastSentAtMs: 0, sequence: 0, lastBuffer: new Uint8Array(512) }
      this.rate.set(endpoint.endpointId, state)
    }

    const from = state.lastBuffer
    const buffer =
      fadeMs > 0
        ? blendBuffers(from, target, Math.min(1, minInterval / Math.max(1, fadeMs)))
        : target
    state.lastBuffer = buffer

    if (opts?.forceEmit === true) {
      this.emitFrame(endpoint, buffer, nowMs, state, { forceEmit: true })
      return { ok: true }
    }

    const elapsed = nowMs - state.lastSentAtMs
    if (elapsed < minInterval) {
      const wait = Math.max(1, minInterval - elapsed)
      const existing = this.coalesceTimers.get(endpoint.endpointId)
      if (existing) clearTimeout(existing)
      this.coalesceTimers.set(
        endpoint.endpointId,
        setTimeout(() => {
          this.coalesceTimers.delete(endpoint.endpointId)
          const latest = this.rate.get(endpoint.endpointId)
          if (!latest) return
          // Drop deferred frames after disarm/disable — never transmit past the gate.
          if (!this.settingsEnabled || !this.profile.enabled) return
          if (!this.profile.armed && !this.isTestingNow()) return
          this.emitFrame(endpoint, latest.lastBuffer, Date.now(), latest)
        }, wait)
      )
      return { ok: true }
    }

    this.emitFrame(endpoint, buffer, nowMs, state)
    return { ok: true }
  }

  private emitFrame(
    endpoint: LightingEndpoint,
    buffer: Uint8Array,
    nowMs: number,
    state: RateState,
    opts?: { forceEmit?: boolean }
  ): void {
    if (opts?.forceEmit !== true) {
      if (!this.settingsEnabled || !this.profile.enabled) return
      if (!this.profile.armed && !this.isTestingNow(nowMs)) return
    }
    const adapter = this.adapters[endpoint.protocol]
    state.sequence = (state.sequence + 1) & 0xff
    void adapter
      .send(endpoint, buffer, state.sequence)
      .then((r) => {
        if (!r.ok) {
          this.lastError = r.message ?? r.code ?? 'send_failed'
          this.phaseOverride = 'degraded'
          this.runFailSafeRelease(adapter, endpoint, state.sequence)
        }
      })
      .catch((err) => {
        this.lastError = err instanceof Error ? err.message : String(err)
        this.phaseOverride = 'failed'
        this.runFailSafeRelease(adapter, endpoint, state.sequence)
      })
    state.lastSentAtMs = nowMs
    state.lastBuffer = buffer
  }

  private runFailSafeRelease(
    adapter: LightingOutputAdapter,
    endpoint: LightingEndpoint,
    sequence: number
  ): void {
    if (this.profile.failSafe !== 'release') return
    void adapter.send(endpoint, new Uint8Array(512), sequence).catch(() => {
      // Fail-safe best-effort — never throw into presentation.
    })
  }
}

let singleton: LightingControlService | null = null

export function getLightingControlService(): LightingControlService {
  if (!singleton) singleton = new LightingControlService()
  return singleton
}

export function resetLightingControlServiceForTests(): void {
  singleton = null
}

export function createLookId(): string {
  return randomUUID()
}
