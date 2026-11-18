/**
 * Time-coded cue scheduler (VRS-236).
 * Ticks on internal nowServiceUs() only — never advances the service clock from TC.
 */

import { randomUUID } from 'node:crypto'
import { nowServiceUs } from '../../db/serviceClock'
import {
  emptyTimecodeCuesProfile,
  evaluateCueTick,
  TIMECODE_CUES_INTEGRATION_CAPABILITY,
  TIMECODE_CUES_TICK_MS,
  validateCueSequence,
  type CuePhase,
  type CueSequence,
  type CueSequenceCue,
  type TimecodeCuesProfile,
  type TimecodeCuesRuntimeStatus
} from '../../shared/timecodeCues'
import { productionFailure, successFromDomainAction } from '../../shared/productionControl/results'
import type {
  ProductionCommandDefinition,
  ProductionCommandRequest,
  ProductionCommandResult,
  ProductionCommandSource
} from '../../shared/productionControl'
import type { ServiceTimeUs } from '../../shared/serviceClockMapping'
import { isCapabilityAllowedForLiveSession } from '../entitlements/capabilityGate'
import { getProductionStateSnapshot } from '../localControl/stateProvider'
import { loadTimecodeCuesProfile, saveTimecodeCuesProfile } from './profileStore'

export type CueCommandExecutor = (request: ProductionCommandRequest) => ProductionCommandResult

export class CueSchedulerService {
  private profile: TimecodeCuesProfile = emptyTimecodeCuesProfile()
  private loaded = false
  private settingsEnabled = false
  private persistEnabled = true
  private lastError: string | null = null
  private suspended = false
  private lastServiceUs: ServiceTimeUs | null = null
  private tickTimer: ReturnType<typeof setInterval> | null = null
  private loadPromise: Promise<void> | null = null
  private mappedUncertaintyByObservationId: Record<string, ServiceTimeUs | null> = {}
  private commandExecutor: CueCommandExecutor | null = null
  /** Injected clock for tests — defaults to db nowServiceUs. */
  private clockFn: () => ServiceTimeUs | null = () => nowServiceUs()

  setCommandExecutor(executor: CueCommandExecutor | null): void {
    this.commandExecutor = executor
  }

  setClockForTests(fn: (() => ServiceTimeUs | null) | null): void {
    this.clockFn = fn ?? (() => nowServiceUs())
  }

  setMappedUncertaintyForTests(map: Record<string, ServiceTimeUs | null>): void {
    this.mappedUncertaintyByObservationId = { ...map }
  }

  /** Observational TC uncertainty update — never mutates the service clock. */
  updateMappedUncertainty(observationId: string, uncertaintyUs: ServiceTimeUs | null): void {
    this.mappedUncertaintyByObservationId[observationId] = uncertaintyUs
  }

  private async persist(): Promise<void> {
    if (!this.persistEnabled || !this.loaded) return
    await saveTimecodeCuesProfile(this.profile)
  }

  async ensureLoaded(): Promise<void> {
    if (this.loaded) return
    if (!this.loadPromise) {
      this.loadPromise = (async () => {
        const loaded = await loadTimecodeCuesProfile()
        // Sticky arm must not survive reload; reconnect does not auto-arm.
        this.profile = {
          ...loaded,
          sequences: loaded.sequences.map((s) => ({
            ...s,
            armed: false,
            armedServiceRunId: null,
            cues: s.cues.map((c) => ({
              ...c,
              armState: c.armState === 'cancelled' ? ('cancelled' as const) : ('disarmed' as const)
            }))
          }))
        }
        this.suspended = false
        this.loaded = true
      })().finally(() => {
        this.loadPromise = null
      })
    }
    await this.loadPromise
  }

  private requireLoaded(): void {
    if (!this.loaded) {
      throw new Error('Timecode cues profile not loaded yet')
    }
  }

  applySettingsEnabled(enabled: boolean): void {
    const next = enabled === true
    if (this.settingsEnabled === next) return
    this.settingsEnabled = next
    if (!next) {
      this.disarmAllInternal()
      this.stopTick()
    } else if (this.profile.enabled) {
      this.startTick()
    }
  }

  isSettingsEnabled(): boolean {
    return this.settingsEnabled
  }

  getProfile(): TimecodeCuesProfile {
    return this.profile
  }

  getStatus(): TimecodeCuesRuntimeStatus {
    let phase: CuePhase = 'disabled'
    if (!this.settingsEnabled || !this.profile.enabled) phase = 'disabled'
    else if (this.lastError) phase = 'failed'
    else if (this.suspended) phase = 'suspended'
    else if (!this.activeArmedSequence()) phase = 'disarmed'
    else if (this.lastServiceUs != null) phase = 'chasing'
    else phase = 'armed'

    const armed = this.activeArmedSequence()
    const snap = getProductionStateSnapshot()
    return {
      phase,
      armed: armed != null,
      enabled: this.settingsEnabled && this.profile.enabled,
      suspended: this.suspended,
      armedSequenceId: armed?.sequenceId ?? null,
      armedServiceRunId: armed?.armedServiceRunId ?? null,
      activeServiceRunId: snap.serviceRunId,
      lastError: this.lastError,
      lastServiceUs: this.lastServiceUs
    }
  }

  getStatusContribution(): {
    cueArmed: boolean
    cuePhase: string
    cueLastError: string | null
  } {
    const s = this.getStatus()
    return {
      cueArmed: s.armed,
      cuePhase: s.phase,
      cueLastError: s.lastError
    }
  }

  replaceProfileForTests(profile: TimecodeCuesProfile): void {
    this.profile = profile
    this.loaded = true
    this.persistEnabled = false
    this.suspended = false
    this.lastError = null
  }

  /** Import seam (VRS-237) — replace profile disarmed and persist. */
  async replaceProfileFromImport(profile: TimecodeCuesProfile): Promise<TimecodeCuesProfile> {
    await this.ensureLoaded()
    this.disarmAllInternal()
    this.stopTick()
    this.profile = {
      ...profile,
      sequences: profile.sequences.map((s) => ({
        ...s,
        armed: false,
        armedServiceRunId: null,
        cues: s.cues.map((c) => ({
          ...c,
          armState: c.armState === 'cancelled' ? ('cancelled' as const) : ('disarmed' as const)
        }))
      }))
    }
    this.suspended = false
    this.lastError = null
    await this.persist()
    if (this.settingsEnabled && this.profile.enabled) this.startTick()
    return this.profile
  }

  async setProfileEnabled(enabled: boolean): Promise<TimecodeCuesProfile> {
    await this.ensureLoaded()
    const next = enabled === true
    if (!next) {
      this.disarmAllInternal()
      this.profile = { ...this.profile, enabled: false }
      this.stopTick()
    } else {
      this.profile = { ...this.profile, enabled: true }
      if (this.settingsEnabled) this.startTick()
    }
    await this.persist()
    return this.profile
  }

  async upsertSequence(sequence: CueSequence): Promise<TimecodeCuesProfile> {
    await this.ensureLoaded()
    const err = validateCueSequence(sequence)
    if (err) throw new Error(err.message)
    // Persist disarmed — arming is runtime-only via commands.
    const stored: CueSequence = {
      ...sequence,
      armed: false,
      armedServiceRunId: null,
      cues: sequence.cues.map((c) => ({
        ...c,
        armState: c.armState === 'cancelled' ? c.armState : 'disarmed'
      }))
    }
    const next = [
      ...this.profile.sequences.filter((s) => s.sequenceId !== stored.sequenceId),
      stored
    ]
    this.profile = { ...this.profile, sequences: next }
    await this.persist()
    return this.profile
  }

  async removeSequence(sequenceId: string): Promise<TimecodeCuesProfile> {
    await this.ensureLoaded()
    const active = this.activeArmedSequence()
    if (active?.sequenceId === sequenceId) {
      this.disarmAllInternal()
    }
    this.profile = {
      ...this.profile,
      sequences: this.profile.sequences.filter((s) => s.sequenceId !== sequenceId)
    }
    await this.persist()
    return this.profile
  }

  startTick(): void {
    if (this.tickTimer != null) return
    if (!this.settingsEnabled || !this.profile.enabled) return
    this.tickTimer = setInterval(() => {
      try {
        this.tickOnce()
      } catch (err) {
        // Failures must not throw into Live presentation.
        this.lastError = err instanceof Error ? err.message : String(err)
      }
    }, TIMECODE_CUES_TICK_MS)
    // Unref so the timer does not keep the process alive in tests / quit.
    if (
      typeof this.tickTimer === 'object' &&
      this.tickTimer !== null &&
      'unref' in this.tickTimer
    ) {
      try {
        ;(this.tickTimer as NodeJS.Timeout).unref()
      } catch {
        // ignore
      }
    }
  }

  stopTick(): void {
    if (this.tickTimer != null) {
      clearInterval(this.tickTimer)
      this.tickTimer = null
    }
  }

  private assertCapabilityForAutomation(): void {
    if (!this.isTimecodeCapabilityAllowed()) {
      throw new Error('Timecode cues capability is not allowed')
    }
  }

  private isTimecodeCapabilityAllowed(): boolean {
    const snap = getProductionStateSnapshot()
    const existing = snap.capabilityAllowed['integration.timecode_cues']
    if (typeof existing === 'boolean') return existing
    try {
      return isCapabilityAllowedForLiveSession(TIMECODE_CUES_INTEGRATION_CAPABILITY)
    } catch {
      return false
    }
  }

  private assertServiceRunBinding(serviceRunId: string): void {
    const snap = getProductionStateSnapshot()
    if (snap.serviceRunId == null || snap.serviceRunId === '') {
      throw new Error('No ACTIVE service run — cannot arm cue sequence')
    }
    if (serviceRunId !== snap.serviceRunId) {
      throw new Error(`serviceRunId ${serviceRunId} does not match ACTIVE run ${snap.serviceRunId}`)
    }
  }

  /** One evaluation tick — service clock is the only authority. */
  tickOnce(nowMs = Date.now()): void {
    if (!this.loaded) return
    if (!this.settingsEnabled || !this.profile.enabled) return

    if (!this.isTimecodeCapabilityAllowed()) {
      this.lastError = 'Timecode cues capability denied — sequence disarmed'
      this.disarmAllInternal()
      this.stopTick()
      return
    }

    const serviceUs = this.clockFn()
    this.lastServiceUs = serviceUs
    if (serviceUs == null) return

    const sequence = this.activeArmedSequence()
    if (!sequence) return

    const snap = getProductionStateSnapshot()
    if (
      sequence.armedServiceRunId == null ||
      snap.serviceRunId == null ||
      sequence.armedServiceRunId !== snap.serviceRunId
    ) {
      this.lastError = 'Armed sequence serviceRunId no longer matches ACTIVE run — disarmed'
      this.disarmAllInternal()
      this.stopTick()
      return
    }

    const result = evaluateCueTick({
      sequence,
      serviceUs,
      nowMs,
      suspended: this.suspended,
      mappedUncertaintyByObservationId: this.mappedUncertaintyByObservationId
    })

    this.replaceSequenceCues(sequence.sequenceId, result.updatedCues)

    if (result.suspend) {
      this.suspended = true
      this.lastError = 'Cue sequence suspended: mapped time uncertainty/loss beyond policy'
      return
    }

    for (const cue of result.fires) {
      try {
        this.fireCue(cue, nowMs)
      } catch (err) {
        this.lastError = err instanceof Error ? err.message : String(err)
        // Continue — never throw into presentation.
      }
    }
  }

  private fireCue(cue: CueSequenceCue, nowMs: number): void {
    const request: ProductionCommandRequest = {
      commandId: cue.commandId,
      params: { ...cue.params },
      target: cue.target,
      idempotencyKey: cue.idempotencyKey,
      correlationId: `cue:${cue.id}:${randomUUID()}`,
      source: 'timecode' satisfies ProductionCommandSource,
      issuedAtMs: nowMs,
      cancelTokenId: null
    }
    if (this.commandExecutor) {
      const result = this.commandExecutor(request)
      if (!result.ok) {
        this.lastError = result.message
      }
      return
    }
    // Lazy bind to avoid circular import at module load.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const bridge = require('../localControl/commandBridge') as {
      executeLocalControlCommandAsync: (req: ProductionCommandRequest) => Promise<{
        ok: boolean
        message?: string
      }>
    }
    void bridge.executeLocalControlCommandAsync(request).then((result) => {
      if (!result.ok && result.message) {
        this.lastError = result.message
      }
    })
  }

  private activeArmedSequence(): CueSequence | null {
    return this.profile.sequences.find((s) => s.armed) ?? null
  }

  private replaceSequenceCues(sequenceId: string, cues: CueSequenceCue[]): void {
    this.profile = {
      ...this.profile,
      sequences: this.profile.sequences.map((s) =>
        s.sequenceId === sequenceId ? { ...s, cues } : s
      )
    }
  }

  private disarmAllInternal(): void {
    this.profile = {
      ...this.profile,
      sequences: this.profile.sequences.map((s) => ({
        ...s,
        armed: false,
        armedServiceRunId: null,
        cues: s.cues.map((c) => ({
          ...c,
          armState:
            c.armState === 'fired' || c.armState === 'cancelled'
              ? c.armState
              : ('disarmed' as const)
        }))
      }))
    }
    this.suspended = false
    void this.persist()
  }

  private assertEnabledForArm(): void {
    if (!this.settingsEnabled || !this.profile.enabled) {
      throw new Error('Timecode cues must be enabled before arming')
    }
  }

  executeValidated(
    request: ProductionCommandRequest,
    definition: ProductionCommandDefinition
  ): ProductionCommandResult {
    const nowMs = Date.now()
    try {
      this.requireLoaded()
      const detail = this.dispatchSync(request)
      return successFromDomainAction({
        commandId: request.commandId,
        correlationId: request.correlationId,
        idempotencyKey: request.idempotencyKey,
        domainAction: definition.domainAction,
        detail,
        completedAtMs: nowMs
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      this.lastError = message
      return productionFailure({
        commandId: request.commandId,
        correlationId: request.correlationId,
        idempotencyKey: request.idempotencyKey,
        kind: message.includes('not loaded') ? 'state' : 'internal',
        code: message.includes('not loaded') ? 'cues_not_ready' : 'cue_execute_failed',
        message,
        completedAtMs: nowMs
      })
    }
  }

  private dispatchSync(request: ProductionCommandRequest): string {
    switch (request.commandId) {
      case 'cue.arm_sequence': {
        this.assertEnabledForArm()
        this.assertCapabilityForAutomation()
        const sequenceId = String(request.params.sequenceId ?? '')
        const serviceRunId = String(request.params.serviceRunId ?? '')
        if (!sequenceId) throw new Error('sequenceId is required')
        if (!serviceRunId) throw new Error('serviceRunId is required')
        this.assertServiceRunBinding(serviceRunId)
        const seq = this.profile.sequences.find((s) => s.sequenceId === sequenceId)
        if (!seq) throw new Error(`Unknown sequence ${sequenceId}`)
        // Disarm any other armed sequence first (one active chase).
        this.profile = {
          ...this.profile,
          sequences: this.profile.sequences.map((s) => {
            if (s.sequenceId !== sequenceId) {
              return {
                ...s,
                armed: false,
                armedServiceRunId: null,
                cues: s.cues.map((c) => ({
                  ...c,
                  armState:
                    c.armState === 'fired' || c.armState === 'cancelled'
                      ? c.armState
                      : ('disarmed' as const)
                }))
              }
            }
            return {
              ...s,
              armed: true,
              armedServiceRunId: serviceRunId,
              cues: s.cues.map((c) => ({
                ...c,
                // Re-arm remaining one-shots; keep fired/cancelled for duplicate suppression.
                armState:
                  c.armState === 'fired' || c.armState === 'cancelled'
                    ? c.armState
                    : ('armed' as const)
              }))
            }
          })
        }
        this.suspended = false
        this.lastError = null
        void this.persist()
        this.startTick()
        return `armed:${sequenceId}`
      }
      case 'cue.disarm_sequence': {
        const sequenceId =
          typeof request.params.sequenceId === 'string' && request.params.sequenceId
            ? request.params.sequenceId
            : this.activeArmedSequence()?.sequenceId
        if (!sequenceId) return 'disarmed:none'
        this.profile = {
          ...this.profile,
          sequences: this.profile.sequences.map((s) =>
            s.sequenceId === sequenceId
              ? {
                  ...s,
                  armed: false,
                  armedServiceRunId: null,
                  cues: s.cues.map((c) => ({
                    ...c,
                    armState:
                      c.armState === 'fired' || c.armState === 'cancelled'
                        ? c.armState
                        : ('disarmed' as const)
                  }))
                }
              : s
          )
        }
        this.suspended = false
        void this.persist()
        return `disarmed:${sequenceId}`
      }
      case 'cue.suspend':
        this.suspended = true
        return 'suspended'
      case 'cue.resume':
        // Catch-up none: overdue cues beyond grace stay skipped/cancelled by evaluateCueTick.
        this.suspended = false
        this.lastError = null
        return 'resumed'
      case 'cue.cancel_remaining': {
        const sequenceId =
          typeof request.params.sequenceId === 'string' && request.params.sequenceId
            ? request.params.sequenceId
            : this.activeArmedSequence()?.sequenceId
        if (!sequenceId) return 'cancel:none'
        this.profile = {
          ...this.profile,
          sequences: this.profile.sequences.map((s) =>
            s.sequenceId === sequenceId
              ? {
                  ...s,
                  cues: s.cues.map((c) =>
                    c.armState === 'armed' || c.armState === 'disarmed'
                      ? { ...c, armState: 'cancelled' as const }
                      : c
                  )
                }
              : s
          )
        }
        void this.persist()
        return `cancel_remaining:${sequenceId}`
      }
      default:
        throw new Error(`Unhandled cue command ${request.commandId}`)
    }
  }
}

let singleton: CueSchedulerService | null = null

export function getCueSchedulerService(): CueSchedulerService {
  if (!singleton) singleton = new CueSchedulerService()
  return singleton
}

export function resetCueSchedulerServiceForTests(): void {
  if (singleton) singleton.stopTick()
  singleton = null
}

export function createSequenceId(): string {
  return randomUUID()
}
