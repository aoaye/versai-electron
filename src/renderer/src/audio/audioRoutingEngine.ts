/**
 * One-device multichannel output engine (VRS-181).
 * Uses Web Audio + required setSinkId. Never falls back to a second device.
 */

import {
  AUDIO_ROUTING_MULTICHANNEL_CAPABILITY,
  AUDIO_SOURCE_BUSES,
  buildBusGainMatrix,
  type AudioRoutingEngineStatus,
  type AudioRoutingProfile,
  type AudioSourceBusId
} from '../../../shared/audioRouting'
import {
  isCapabilityAllowedForLiveSessionInStore,
  isCapabilityAllowedInStore
} from '../stores/entitlementStore'
import { useServiceEventStore } from '../stores/serviceEventStore'

const TEST_TONE_TIMEOUT_MS = 10_000
const METER_INTERVAL_MS = 100

type SinkCapableContext = AudioContext & {
  setSinkId?: (deviceId: string) => Promise<void>
  sinkId?: string
}

export type AudioRoutingEngineListener = (status: AudioRoutingEngineStatus) => void

export class AudioRoutingEngine {
  private ctx: SinkCapableContext | null = null
  private profile: AudioRoutingProfile | null = null
  private busGains = new Map<AudioSourceBusId, GainNode>()
  private hwGains: GainNode[] = []
  private merger: ChannelMergerNode | null = null
  private meters: AnalyserNode[] = []
  private meterPeaks: number[] = []
  private meterTimer: ReturnType<typeof setInterval> | null = null
  private toneOsc: OscillatorNode | null = null
  private toneGain: GainNode | null = null
  private toneTimer: ReturnType<typeof setTimeout> | null = null
  private mediaLinks = new Map<HTMLMediaElement, MediaElementAudioSourceNode>()
  private phase: AudioRoutingEngineStatus['phase'] = 'inactive'
  private detail = 'Routing inactive'
  private latencyMs: number | null = null
  private readonly listeners = new Set<AudioRoutingEngineListener>()
  private devicechangeHandler: (() => void) | null = null
  private ctxErrorHandler: (() => void) | null = null
  /** Bumped when graph is torn down so React can remount media elements. */
  private mediaGeneration = 0

  subscribe(listener: AudioRoutingEngineListener): () => void {
    this.listeners.add(listener)
    listener(this.getStatus())
    return () => this.listeners.delete(listener)
  }

  getMediaGeneration(): number {
    return this.mediaGeneration
  }

  getStatus(): AudioRoutingEngineStatus {
    return {
      phase: this.phase,
      sampleRate: this.ctx?.sampleRate ?? null,
      bufferSize: this.profile?.bufferSize ?? null,
      latencyMs: this.latencyMs,
      testToneActive: this.toneOsc !== null,
      detail: this.detail,
      outputMeters: [...this.meterPeaks]
    }
  }

  async activate(profile: AudioRoutingProfile): Promise<AudioRoutingEngineStatus> {
    const openRun = useServiceEventStore.getState().openRun
    const frozen =
      openRun?.status === 'ACTIVE'
        ? (openRun.capabilitySnapshot?.decisions[AUDIO_ROUTING_MULTICHANNEL_CAPABILITY] ?? null)
        : null
    const allowed =
      openRun?.status === 'ACTIVE'
        ? isCapabilityAllowedForLiveSessionInStore(AUDIO_ROUTING_MULTICHANNEL_CAPABILITY, frozen)
        : isCapabilityAllowedInStore(AUDIO_ROUTING_MULTICHANNEL_CAPABILITY)
    if (!allowed) {
      this.setPhase('inactive', 'Multichannel routing requires audio.routing.multichannel')
      return this.getStatus()
    }
    await this.deactivate('restarting', { preserveGeneration: true })
    this.profile = profile
    if (!profile.device?.deviceId) {
      this.setPhase('unavailable', 'Select a multichannel output device')
      return this.getStatus()
    }
    this.setPhase('starting', 'opening output device')
    try {
      const ctxOptions: AudioContextOptions = {}
      if (profile.sampleRate && profile.sampleRate > 0) {
        ctxOptions.sampleRate = profile.sampleRate
      }
      const ctx = new AudioContext(ctxOptions) as SinkCapableContext
      this.ctx = ctx
      const onContextError = (): void => {
        if (this.ctx !== ctx) return
        console.warn('[audioRoutingEngine] AudioContext reported a device/renderer error')
        this.stopTestTone()
        void this.teardownGraph()
        this.mediaGeneration += 1
        this.mediaLinks.clear()
        this.setPhase('failed', 'Audio output device encountered an error')
      }
      this.ctxErrorHandler = onContextError
      ctx.addEventListener?.('error', onContextError)
      if (typeof ctx.setSinkId !== 'function') {
        await ctx.close()
        this.ctx = null
        this.setPhase(
          'unavailable',
          'This runtime cannot bind a specific output device (setSinkId missing)'
        )
        return this.getStatus()
      }
      await ctx.setSinkId(profile.device.deviceId)
      if (ctx.state === 'suspended') await ctx.resume()

      const hwCount = Math.max(2, profile.device.channelCount, ctx.destination.maxChannelCount || 2)
      try {
        ctx.destination.channelCount = Math.min(hwCount, ctx.destination.maxChannelCount || hwCount)
        ctx.destination.channelCountMode = 'explicit'
        ctx.destination.channelInterpretation = 'discrete'
      } catch {
        // Stereo-only destinations still accept a merger clipped to channelCount.
      }

      const outChannels = Math.min(hwCount, ctx.destination.channelCount || 2)
      this.merger = ctx.createChannelMerger(outChannels)
      this.hwGains = []
      this.meters = []
      this.meterPeaks = new Array(outChannels).fill(0)
      for (let ch = 0; ch < outChannels; ch++) {
        const g = ctx.createGain()
        g.gain.value = 1
        const analyser = ctx.createAnalyser()
        analyser.fftSize = 256
        g.connect(analyser)
        analyser.connect(this.merger, 0, ch)
        this.hwGains.push(g)
        this.meters.push(analyser)
      }
      this.merger.connect(ctx.destination)

      this.busGains.clear()
      for (const bus of AUDIO_SOURCE_BUSES) {
        const g = ctx.createGain()
        g.gain.value = 1
        this.busGains.set(bus, g)
      }

      this.applyMatrix(profile, outChannels)
      this.latencyMs = Math.round((ctx.baseLatency + (ctx.outputLatency || 0)) * 1000)
      this.startMeters()
      this.watchDevices(profile.device.deviceId)
      // Force media remount so createMediaElementSource can bind fresh elements.
      this.mediaGeneration += 1
      this.mediaLinks.clear()
      this.setPhase('live', `routing on ${profile.device.label}`)
    } catch (err) {
      this.setPhase('failed', err instanceof Error ? err.message : String(err))
      await this.teardownGraph()
    }
    return this.getStatus()
  }

  async deactivate(
    reason = 'stopped',
    options?: { preserveGeneration?: boolean }
  ): Promise<AudioRoutingEngineStatus> {
    this.stopTestTone()
    this.unwatchDevices()
    this.stopMeters()
    await this.teardownGraph()
    this.profile = null
    if (!options?.preserveGeneration) {
      this.mediaGeneration += 1
      this.mediaLinks.clear()
    }
    this.setPhase('inactive', reason)
    return this.getStatus()
  }

  updateProfile(profile: AudioRoutingProfile): void {
    this.profile = profile
    if (this.phase === 'live' || this.phase === 'starting') {
      void this.activate(profile)
    }
  }

  /**
   * Attach a media element to MAIN_L / MAIN_R (stereo split).
   * Element may only be sourced once per AudioContext lifetime.
   */
  attachMediaElement(el: HTMLMediaElement): void {
    if (!this.ctx || this.phase !== 'live') return
    let source = this.mediaLinks.get(el)
    if (!source) {
      try {
        source = this.ctx.createMediaElementSource(el)
        this.mediaLinks.set(el, source)
      } catch {
        return
      }
    }
    const splitter = this.ctx.createChannelSplitter(2)
    source.disconnect()
    source.connect(splitter)
    const left = this.busGains.get('MAIN_L')
    const right = this.busGains.get('MAIN_R')
    if (left) splitter.connect(left, 0)
    if (right) splitter.connect(right, 1)
  }

  startTestTone(bus: AudioSourceBusId = 'MAIN_L'): boolean {
    if (!this.ctx || this.phase !== 'live') return false
    this.stopTestTone()
    const dest = this.busGains.get(bus)
    if (!dest) return false
    const osc = this.ctx.createOscillator()
    const g = this.ctx.createGain()
    osc.frequency.value = 440
    g.gain.value = 0.2
    osc.connect(g)
    g.connect(dest)
    osc.start()
    this.toneOsc = osc
    this.toneGain = g
    this.toneTimer = setTimeout(() => this.stopTestTone(), TEST_TONE_TIMEOUT_MS)
    this.detail = `test tone on ${bus}`
    this.emit()
    return true
  }

  stopTestTone(): void {
    if (this.toneTimer) {
      clearTimeout(this.toneTimer)
      this.toneTimer = null
    }
    try {
      this.toneOsc?.stop()
      this.toneOsc?.disconnect()
      this.toneGain?.disconnect()
    } catch {
      // ignore
    }
    this.toneOsc = null
    this.toneGain = null
    if (this.phase === 'live')
      this.detail = this.profile?.device?.label
        ? `routing on ${this.profile.device.label}`
        : 'routing live'
    this.emit()
  }

  private applyMatrix(profile: AudioRoutingProfile, outChannels: number): void {
    if (!this.ctx) return
    const matrix = buildBusGainMatrix(profile.routes, outChannels)
    for (const bus of AUDIO_SOURCE_BUSES) {
      const busNode = this.busGains.get(bus)
      if (!busNode) continue
      busNode.disconnect()
      const gains = matrix[bus].byHardware
      for (let ch = 0; ch < outChannels; ch++) {
        const hw = this.hwGains[ch]
        if (!hw) continue
        const amount = gains[ch] ?? 0
        if (amount <= 0) continue
        const g = this.ctx.createGain()
        g.gain.value = amount
        busNode.connect(g)
        g.connect(hw)
      }
    }
  }

  private startMeters(): void {
    this.stopMeters()
    this.meterTimer = setInterval(() => {
      const data = new Uint8Array(128)
      for (let i = 0; i < this.meters.length; i++) {
        const analyser = this.meters[i]!
        analyser.getByteTimeDomainData(data)
        let peak = 0
        for (let j = 0; j < data.length; j++) {
          const v = Math.abs((data[j]! - 128) / 128)
          if (v > peak) peak = v
        }
        this.meterPeaks[i] = peak
      }
      this.emit()
    }, METER_INTERVAL_MS)
  }

  private stopMeters(): void {
    if (this.meterTimer) {
      clearInterval(this.meterTimer)
      this.meterTimer = null
    }
  }

  private watchDevices(deviceId: string): void {
    this.unwatchDevices()
    if (!navigator.mediaDevices?.addEventListener) return
    this.devicechangeHandler = () => {
      void this.onDeviceChange(deviceId)
    }
    navigator.mediaDevices.addEventListener('devicechange', this.devicechangeHandler)
  }

  private unwatchDevices(): void {
    if (this.devicechangeHandler && navigator.mediaDevices?.removeEventListener) {
      navigator.mediaDevices.removeEventListener('devicechange', this.devicechangeHandler)
    }
    this.devicechangeHandler = null
  }

  private async onDeviceChange(expectedId: string): Promise<void> {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices()
      const stillThere = devices.some((d) => d.kind === 'audiooutput' && d.deviceId === expectedId)
      if (!stillThere) {
        this.stopTestTone()
        await this.teardownGraph()
        this.mediaGeneration += 1
        this.mediaLinks.clear()
        this.setPhase('device_lost', 'Output device lost — audio silenced (no default fallback)')
      }
    } catch {
      // ignore enumeration failures
    }
  }

  private async teardownGraph(): Promise<void> {
    this.stopMeters()
    try {
      if (this.ctx && this.ctxErrorHandler) {
        this.ctx.removeEventListener?.('error', this.ctxErrorHandler)
      }
      this.ctxErrorHandler = null
      this.merger?.disconnect()
      for (const g of this.hwGains) g.disconnect()
      for (const g of this.busGains.values()) g.disconnect()
      await this.ctx?.close()
    } catch {
      // ignore
    }
    this.ctx = null
    this.merger = null
    this.hwGains = []
    this.meters = []
    this.meterPeaks = []
    this.busGains.clear()
    this.latencyMs = null
  }

  private setPhase(phase: AudioRoutingEngineStatus['phase'], detail: string): void {
    this.phase = phase
    this.detail = detail
    this.emit()
  }

  private emit(): void {
    const status = this.getStatus()
    for (const listener of this.listeners) listener(status)
  }
}

let engine: AudioRoutingEngine | null = null

export function getAudioRoutingEngine(): AudioRoutingEngine {
  if (!engine) engine = new AudioRoutingEngine()
  return engine
}

export function resetAudioRoutingEngine(): void {
  void engine?.deactivate('reset')
  engine = null
}
