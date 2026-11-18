/**
 * MIDI control service (VRS-234): learn, match, dispatch via VRS-230, feedback stamps.
 */

import { randomUUID } from 'node:crypto'
import {
  createCcConditionerState,
  encodeFeedbackBytes,
  findMatchingMappings,
  isMidiCommandEligible,
  MidiFeedbackStampBook,
  migrateMidiControlProfile,
  parseMidiMessage,
  resolveDeviceBindings,
  shouldAcceptCcValue,
  type CcConditionerState,
  type MidiControlProfile,
  type MidiLearnCapture,
  type MidiMapping,
  type MidiMessageFilter,
  type MidiParsedMessage,
  type MidiPortSnapshot
} from '../../shared/midiControl'
import {
  buildProductionControlRegistry,
  deriveProductionFeedback,
  type ProductionCommandRequest,
  type ProductionCommandResult
} from '../../shared/productionControl'
import { executeLocalControlCommandAsync } from '../localControl/commandBridge'
import { getProductionStateSnapshot } from '../localControl/stateProvider'
import { loadMidiControlProfile, saveMidiControlProfile } from './profileStore'

const registry = buildProductionControlRegistry()

function filterFromMessage(message: MidiParsedMessage): MidiMessageFilter {
  const filter: MidiMessageFilter = {
    kinds: [message.kind],
    channels: message.channel != null ? [message.channel] : []
  }
  if (message.data1 != null) {
    filter.data1Min = message.data1
    filter.data1Max = message.data1
  }
  return filter
}

export interface MidiIngestInput {
  bindingId: string
  portId: string | null
  nameHint: string | null
  manufacturerHint: string | null
  bytes: number[]
  nowMs?: number
}

export interface MidiIngestResult {
  ignored: boolean
  reason?: string
  learnCapture?: MidiLearnCapture | null
  dispatched: Array<{ mappingId: string; result: ProductionCommandResult }>
  feedbackOut: Array<{ bindingId: string; bytes: number[]; outputPortId: string | null }>
}

export interface MidiConfirmLearnInput {
  commandId: string
  targetKind?: MidiMapping['targetKind']
  targetId?: string | null
  label?: string
  feedbackEventId?: string | null
  feedbackOut?: MidiMapping['feedbackOut']
  feedbackOutputPortId?: string | null
}

export class MidiControlService {
  private profile: MidiControlProfile = migrateMidiControlProfile(null)
  private loaded = false
  private settingsEnabled = false
  private learnActive = false
  private pendingCapture: MidiLearnCapture | null = null
  private readonly stamps = new MidiFeedbackStampBook()
  private readonly ccState = new Map<string, CcConditionerState>()
  private persistEnabled = true

  private async persist(): Promise<void> {
    if (!this.persistEnabled) return
    await saveMidiControlProfile(this.profile)
  }

  async ensureLoaded(): Promise<void> {
    if (this.loaded) return
    this.profile = await loadMidiControlProfile()
    this.loaded = true
  }

  applySettingsEnabled(enabled: boolean): void {
    this.settingsEnabled = enabled === true
  }

  isSettingsEnabled(): boolean {
    return this.settingsEnabled
  }

  getProfile(): MidiControlProfile {
    return this.profile
  }

  getPendingLearnCapture(): MidiLearnCapture | null {
    return this.pendingCapture
  }

  isLearnActive(): boolean {
    return this.learnActive
  }

  async setProfileEnabled(enabled: boolean): Promise<MidiControlProfile> {
    await this.ensureLoaded()
    this.profile = { ...this.profile, enabled: enabled === true }
    await this.persist()
    return this.profile
  }

  async syncPorts(ports: MidiPortSnapshot[]): Promise<MidiControlProfile> {
    await this.ensureLoaded()
    const previous = new Map(this.profile.devices.map((d) => [d.bindingId, d]))
    const resolved = resolveDeviceBindings(this.profile.devices, ports)
    for (const next of resolved) {
      const prev = previous.get(next.bindingId)
      if (prev && prev.matchState !== 'bound' && next.matchState === 'bound') {
        this.stamps.clear()
      }
      if (prev && prev.lastPortId && next.lastPortId && prev.lastPortId !== next.lastPortId) {
        this.stamps.clear()
      }
    }
    this.profile = { ...this.profile, devices: resolved }
    await this.persist()
    return this.profile
  }

  startLearn(): void {
    this.learnActive = true
    this.pendingCapture = null
  }

  cancelLearn(): void {
    this.learnActive = false
    this.pendingCapture = null
  }

  async confirmLearn(input: MidiConfirmLearnInput): Promise<MidiControlProfile> {
    await this.ensureLoaded()
    const capture = this.pendingCapture
    if (!capture || !isMidiCommandEligible(capture.message)) {
      throw new Error('No confirmed learn capture available')
    }
    if (!getProductionCommandExists(input.commandId)) {
      throw new Error(`Unknown command ${input.commandId}`)
    }

    let devices = [...this.profile.devices]
    let binding = devices.find((d) => d.bindingId === capture.bindingId)
    if (!binding) {
      binding = {
        bindingId: capture.bindingId,
        role: 'input',
        nameHint: capture.nameHint,
        manufacturerHint: capture.manufacturerHint,
        lastPortId: capture.portId,
        matchState: capture.portId ? 'bound' : 'unbound'
      }
      devices = [...devices, binding]
    } else {
      devices = devices.map((d) =>
        d.bindingId === binding!.bindingId
          ? {
              ...d,
              nameHint: capture.nameHint ?? d.nameHint,
              manufacturerHint: capture.manufacturerHint ?? d.manufacturerHint,
              lastPortId: capture.portId ?? d.lastPortId,
              matchState: capture.portId ? 'bound' : d.matchState
            }
          : d
      )
    }

    const mapping: MidiMapping = {
      mappingId: randomUUID(),
      bindingId: binding.bindingId,
      filter: filterFromMessage(capture.message),
      commandId: input.commandId,
      targetKind: input.targetKind ?? 'none',
      targetId: input.targetId ?? null,
      label: input.label,
      feedbackEventId: input.feedbackEventId ?? null,
      feedbackOut: input.feedbackOut ?? null,
      feedbackOutputPortId: input.feedbackOutputPortId ?? null,
      ccPolicy:
        capture.message.kind === 'cc' ? { debounceMs: 40, hysteresis: 2, edge: 'any' } : undefined
    }

    this.profile = {
      ...this.profile,
      devices,
      mappings: [...this.profile.mappings, mapping]
    }
    this.learnActive = false
    this.pendingCapture = null
    await this.persist()
    return this.profile
  }

  async removeMapping(mappingId: string): Promise<MidiControlProfile> {
    await this.ensureLoaded()
    this.profile = {
      ...this.profile,
      mappings: this.profile.mappings.filter((m) => m.mappingId !== mappingId)
    }
    await this.persist()
    return this.profile
  }

  async attachDevice(input: {
    bindingId: string
    portId: string
    nameHint?: string | null
    manufacturerHint?: string | null
  }): Promise<MidiControlProfile> {
    await this.ensureLoaded()
    const portId = String(input.portId || '')
    if (!portId) throw new Error('portId required')
    const devices = this.profile.devices.map((d) =>
      d.bindingId === input.bindingId
        ? {
            ...d,
            lastPortId: portId,
            nameHint: input.nameHint ?? d.nameHint,
            manufacturerHint: input.manufacturerHint ?? d.manufacturerHint,
            matchState: 'bound' as const
          }
        : d
    )
    if (!devices.some((d) => d.bindingId === input.bindingId)) {
      throw new Error(`Unknown binding ${input.bindingId}`)
    }
    this.stamps.clear()
    this.profile = { ...this.profile, devices }
    await this.persist()
    return this.profile
  }

  async ingest(input: MidiIngestInput): Promise<MidiIngestResult> {
    await this.ensureLoaded()
    const nowMs = input.nowMs ?? Date.now()
    const parsed = parseMidiMessage(input.bytes)
    if (!parsed) {
      return { ignored: true, reason: 'empty', dispatched: [], feedbackOut: [] }
    }
    if (parsed.isTimeCode) {
      return { ignored: true, reason: 'mtc', dispatched: [], feedbackOut: [] }
    }

    const statusByte = input.bytes[0] & 0xff
    if (
      this.stamps.isEcho({
        bindingId: input.bindingId,
        statusByte,
        data1: parsed.data1 ?? 0,
        data2: parsed.data2,
        nowMs
      })
    ) {
      return { ignored: true, reason: 'echo', dispatched: [], feedbackOut: [] }
    }

    if (this.learnActive && isMidiCommandEligible(parsed)) {
      this.pendingCapture = {
        bindingId: input.bindingId,
        portId: input.portId,
        nameHint: input.nameHint,
        manufacturerHint: input.manufacturerHint,
        message: parsed,
        capturedAtMs: nowMs
      }
      return {
        ignored: false,
        learnCapture: this.pendingCapture,
        dispatched: [],
        feedbackOut: []
      }
    }

    if (!this.settingsEnabled || !this.profile.enabled) {
      return { ignored: true, reason: 'disabled', dispatched: [], feedbackOut: [] }
    }

    const device = this.profile.devices.find((d) => d.bindingId === input.bindingId)
    if (!device || device.matchState !== 'bound') {
      return { ignored: true, reason: 'unbound', dispatched: [], feedbackOut: [] }
    }

    const matches = findMatchingMappings(parsed, this.profile.mappings, input.bindingId)
    const dispatched: MidiIngestResult['dispatched'] = []
    const feedbackOut: MidiIngestResult['feedbackOut'] = []

    for (const mapping of matches) {
      if (parsed.kind === 'cc' && mapping.ccPolicy) {
        const key = `${mapping.mappingId}`
        let state = this.ccState.get(key)
        if (!state) {
          state = createCcConditionerState()
          this.ccState.set(key, state)
        }
        const value = parsed.data2 ?? 0
        if (!shouldAcceptCcValue(value, nowMs, mapping.ccPolicy, state)) continue
      }

      const request: ProductionCommandRequest = {
        commandId: mapping.commandId,
        params: {},
        target: {
          kind: mapping.targetKind === 'none' ? 'none' : mapping.targetKind,
          id: mapping.targetId
        },
        idempotencyKey: `${mapping.mappingId}:${nowMs}`,
        correlationId: randomUUID(),
        source: 'midi',
        issuedAtMs: nowMs,
        cancelTokenId: null
      }
      const result = await executeLocalControlCommandAsync(request)
      dispatched.push({ mappingId: mapping.mappingId, result })

      if (mapping.feedbackOut && mapping.feedbackEventId) {
        const snapshot = getProductionStateSnapshot()
        const feedback = deriveProductionFeedback(registry.events, snapshot)
        const entry = feedback.find((f) => f.eventId === mapping.feedbackEventId)
        const value =
          typeof entry?.value === 'number'
            ? entry.value
            : entry?.value === true
              ? 127
              : entry?.value === false
                ? 0
                : 0
        const encoded = encodeFeedbackBytes({
          kind: mapping.feedbackOut.kind,
          channel: mapping.feedbackOut.channel,
          data1: mapping.feedbackOut.data1,
          value
        })
        this.stamps.record({
          bindingId: input.bindingId,
          statusByte: encoded.statusByte,
          data1: encoded.data1,
          data2: encoded.data2,
          stateAtMs: nowMs,
          correlationHint: request.correlationId
        })
        feedbackOut.push({
          bindingId: input.bindingId,
          bytes: encoded.bytes,
          outputPortId: mapping.feedbackOutputPortId ?? null
        })
      }
    }

    return { ignored: false, dispatched, feedbackOut, learnCapture: this.pendingCapture }
  }

  /** Test seam — replace loaded profile without disk. */
  replaceProfileForTests(profile: MidiControlProfile): void {
    this.profile = profile
    this.loaded = true
    this.persistEnabled = false
  }

  /** Import seam (VRS-237) — replace profile and persist. */
  async replaceProfileFromImport(profile: MidiControlProfile): Promise<MidiControlProfile> {
    await this.ensureLoaded()
    this.profile = migrateMidiControlProfile(profile)
    this.learnActive = false
    this.pendingCapture = null
    await this.persist()
    return this.profile
  }

  clearStampsForTests(): void {
    this.stamps.clear()
  }

  recordFeedbackStampForTests(input: {
    bindingId: string
    bytes: number[]
    stateAtMs: number
  }): void {
    const statusByte = input.bytes[0] & 0xff
    this.stamps.record({
      bindingId: input.bindingId,
      statusByte,
      data1: input.bytes[1] ?? 0,
      data2: input.bytes[2] ?? null,
      stateAtMs: input.stateAtMs,
      correlationHint: null
    })
  }
}

function getProductionCommandExists(commandId: string): boolean {
  return registry.commands.some((c) => c.id === commandId)
}

let singleton: MidiControlService | null = null

export function getMidiControlService(): MidiControlService {
  if (!singleton) singleton = new MidiControlService()
  return singleton
}

export function resetMidiControlServiceForTests(): void {
  singleton = null
}
