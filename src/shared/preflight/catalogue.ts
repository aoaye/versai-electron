/**
 * Production preflight catalogue (VRS-182).
 * Never blocks core manual Audience presentation.
 */

import type { CapabilityKey, EntitlementDecision } from '../capabilities/types'
import { NDI_INTEGRATION_CAPABILITY } from '../ndi/types'
import { STAGE_MULTI_PROFILE_CAPABILITY } from '../stageProfiles/types'
import { AUDIO_ROUTING_MULTICHANNEL_CAPABILITY } from '../audioRouting/types'
import { MIDI_INTEGRATION_CAPABILITY } from '../midiControl/types'
import { LIGHTING_INTEGRATION_CAPABILITY } from '../lightingControl/types'
import { TIMECODE_CUES_INTEGRATION_CAPABILITY } from '../timecodeCues/types'
import type { StageRouteLibrary } from '../stageRoutes/types'
import { countEnabledRoutes } from '../stageRoutes/normalize'
import type { NdiRuntimeStatus } from '../ndi/types'
import type { AudioRoutingEngineStatus } from '../audioRouting/types'
import {
  summarizeEntitlementSnapshot,
  resolveEntitlementOperationalState
} from '../entitlements/lifecycleDisplay'
import type { PublicEntitlementSnapshot } from '../entitlements/types'

export type PreflightSeverity = 'ready' | 'warning' | 'blocked_for_capability' | 'unavailable'

export type PreflightSubsystem =
  | 'stage_routes'
  | 'ndi'
  | 'audio_routing'
  | 'recording'
  | 'transcript'
  | 'timecode'
  | 'output_load'
  | 'entitlements'
  | 'displays'
  | 'local_control'
  | 'midi'
  | 'lighting'
  | 'timecode_cues'

export interface PreflightCheckResult {
  id: string
  subsystem: PreflightSubsystem
  severity: PreflightSeverity
  title: string
  detail: string
  capabilityKey?: CapabilityKey
  /** When false, the subsystem is off / not configured — still listed for honesty. */
  configured: boolean
  /** Invariant: always false — Core Audience must remain available. */
  blockingCore: false
}

export interface ProductionPreflightRecordingSection {
  policyDefault: boolean
  retentionDays: number
  maxGb: number
  usedBytesEstimate: number | null
  storageWritable: boolean | null
}

export interface ProductionPreflightReport {
  checkedAtMs: number
  results: PreflightCheckResult[]
  recording: ProductionPreflightRecordingSection
}

export interface ProductionPreflightContext {
  nowMs: number
  stageRoutes: StageRouteLibrary | null
  stageEnabled: boolean
  audienceDisplayAssigned: boolean
  audienceEnabled: boolean
  ndiConfigured: boolean
  ndiStatus: NdiRuntimeStatus | null
  audioConfigured: boolean
  audioStatus: AudioRoutingEngineStatus | null
  recordingEnabledDefault: boolean
  recordingRetentionDays: number
  recordingMaxGb: number
  recordingUsedBytes: number | null
  recordingStorageWritable: boolean | null
  /** VRS-218 transcript retention (distinct from recording). */
  transcriptRetentionMode: import('../serviceTranscript').TranscriptRetentionMode
  transcriptRetentionDays: number
  timecodeConfigured: boolean
  timecodeLocked: boolean | null
  /** Local Control HTTP/WS surface (VRS-237). */
  localControlConfigured: boolean
  localControlListening: boolean | null
  /** MIDI integration probes (VRS-237). */
  midiConfigured: boolean
  midiCapabilityAllowed: boolean | null
  midiDeviceIssue: string | null
  /** Lighting integration probes (VRS-237). */
  lightingConfigured: boolean
  lightingCapabilityAllowed: boolean | null
  lightingPhase: string | null
  lightingLastError: string | null
  /** Time-coded cue sequences (VRS-237). */
  timecodeCuesConfigured: boolean
  timecodeCuesCapabilityAllowed: boolean | null
  timecodeCuesPhase: string | null
  timecodeCuesLastError: string | null
  decisions: Readonly<Record<string, EntitlementDecision>>
  /** Optional public entitlement snapshot fields for the entitlements.snapshot row (VRS-189). */
  entitlementSnapshot?: Pick<
    PublicEntitlementSnapshot,
    | 'product'
    | 'status'
    | 'errorCode'
    | 'errorDetail'
    | 'issuedAtMs'
    | 'refreshAtMs'
    | 'offlineValidUntilMs'
    | 'context'
  > | null
}

function decisionAllowed(
  decisions: Readonly<Record<string, EntitlementDecision>>,
  key: CapabilityKey
): boolean {
  return decisions[key]?.outcome === 'ALLOWED'
}

export function buildProductionPreflightReport(
  ctx: ProductionPreflightContext
): ProductionPreflightReport {
  const results: PreflightCheckResult[] = []

  // Displays / Audience
  if (ctx.audienceEnabled && !ctx.audienceDisplayAssigned) {
    results.push({
      id: 'displays.audience.unassigned',
      subsystem: 'displays',
      severity: 'warning',
      title: 'Audience display not assigned',
      detail:
        'Audience is enabled without a chosen display. VersAI will not silently pick a screen — assign one in Outputs.',
      configured: true,
      blockingCore: false
    })
  } else {
    results.push({
      id: 'displays.audience.ok',
      subsystem: 'displays',
      severity: 'ready',
      title: 'Audience display',
      detail: ctx.audienceEnabled
        ? 'Audience has a display assignment.'
        : 'Audience output is not enabled.',
      configured: ctx.audienceEnabled,
      blockingCore: false
    })
  }

  // Stage routes
  if (ctx.stageEnabled && ctx.stageRoutes) {
    const enabled = countEnabledRoutes(ctx.stageRoutes)
    const disconnected = ctx.stageRoutes.routes.filter(
      (r) => r.enabled && r.bindingStatus === 'disconnected'
    )
    if (disconnected.length > 0) {
      results.push({
        id: 'stage.routes.disconnected',
        subsystem: 'stage_routes',
        severity: 'warning',
        title: 'Stage route display disconnected',
        detail: `${disconnected.map((r) => r.name).join(', ')} need a display before service.`,
        configured: true,
        blockingCore: false
      })
    }
    if (enabled > 1 && !decisionAllowed(ctx.decisions, STAGE_MULTI_PROFILE_CAPABILITY)) {
      results.push({
        id: 'stage.routes.multi_blocked',
        subsystem: 'stage_routes',
        severity: 'blocked_for_capability',
        title: 'Multiple Stage routes need entitlement',
        detail:
          'Core Free allows one enabled Stage route. Extra routes stay configured but will not open.',
        capabilityKey: STAGE_MULTI_PROFILE_CAPABILITY,
        configured: true,
        blockingCore: false
      })
    } else if (enabled >= 1) {
      results.push({
        id: 'stage.routes.ok',
        subsystem: 'stage_routes',
        severity: 'ready',
        title: 'Stage routes',
        detail: `${enabled} Stage route(s) enabled.`,
        configured: true,
        blockingCore: false
      })
    }
  }

  // NDI
  if (ctx.ndiConfigured) {
    if (!decisionAllowed(ctx.decisions, NDI_INTEGRATION_CAPABILITY)) {
      results.push({
        id: 'ndi.capability',
        subsystem: 'ndi',
        severity: 'blocked_for_capability',
        title: 'NDI not entitled',
        detail: 'NDI is enabled in settings but integration.ndi is not allowed.',
        capabilityKey: NDI_INTEGRATION_CAPABILITY,
        configured: true,
        blockingCore: false
      })
    } else if (ctx.ndiStatus?.phase === 'unavailable' || ctx.ndiStatus?.phase === 'failed') {
      results.push({
        id: 'ndi.runtime',
        subsystem: 'ndi',
        severity: 'unavailable',
        title: 'NDI runtime unavailable',
        detail: ctx.ndiStatus.detail || 'NDI cannot start on this machine.',
        capabilityKey: NDI_INTEGRATION_CAPABILITY,
        configured: true,
        blockingCore: false
      })
    } else {
      results.push({
        id: 'ndi.ok',
        subsystem: 'ndi',
        severity: 'ready',
        title: 'NDI network output',
        detail: `NDI status: ${ctx.ndiStatus?.phase ?? 'unknown'}.`,
        capabilityKey: NDI_INTEGRATION_CAPABILITY,
        configured: true,
        blockingCore: false
      })
    }
  }

  // Audio routing
  if (ctx.audioConfigured) {
    if (!decisionAllowed(ctx.decisions, AUDIO_ROUTING_MULTICHANNEL_CAPABILITY)) {
      results.push({
        id: 'audio.capability',
        subsystem: 'audio_routing',
        severity: 'blocked_for_capability',
        title: 'Multichannel audio not entitled',
        detail: 'Audio routing profile is present but audio.routing.multichannel is not allowed.',
        capabilityKey: AUDIO_ROUTING_MULTICHANNEL_CAPABILITY,
        configured: true,
        blockingCore: false
      })
    } else if (
      ctx.audioStatus?.phase === 'device_lost' ||
      ctx.audioStatus?.phase === 'unavailable'
    ) {
      results.push({
        id: 'audio.device',
        subsystem: 'audio_routing',
        severity: 'unavailable',
        title: 'Audio routing device issue',
        detail: ctx.audioStatus.detail || 'Selected multichannel device is unavailable.',
        capabilityKey: AUDIO_ROUTING_MULTICHANNEL_CAPABILITY,
        configured: true,
        blockingCore: false
      })
    } else {
      results.push({
        id: 'audio.ok',
        subsystem: 'audio_routing',
        severity: 'ready',
        title: 'Multichannel audio',
        detail: `Routing phase: ${ctx.audioStatus?.phase ?? 'inactive'}.`,
        capabilityKey: AUDIO_ROUTING_MULTICHANNEL_CAPABILITY,
        configured: true,
        blockingCore: false
      })
    }
  }

  // Recording storage
  if (ctx.recordingStorageWritable === false) {
    results.push({
      id: 'recording.storage',
      subsystem: 'recording',
      severity: 'warning',
      title: 'Recording storage not writable',
      detail: 'Local recordings folder is not writable. Core presentation still works.',
      configured: true,
      blockingCore: false
    })
  } else if (
    ctx.recordingUsedBytes != null &&
    ctx.recordingMaxGb > 0 &&
    ctx.recordingUsedBytes >= ctx.recordingMaxGb * 1024 * 1024 * 1024
  ) {
    results.push({
      id: 'recording.quota',
      subsystem: 'recording',
      severity: 'warning',
      title: 'Recording storage at cap',
      detail: `Used recordings meet or exceed the ${ctx.recordingMaxGb} GB local cap.`,
      configured: true,
      blockingCore: false
    })
  } else {
    results.push({
      id: 'recording.ok',
      subsystem: 'recording',
      severity: 'ready',
      title: 'Local recording storage',
      detail: `Default record: ${ctx.recordingEnabledDefault ? 'on' : 'off'}; retention ${ctx.recordingRetentionDays}d; cap ${ctx.recordingMaxGb} GB.`,
      configured: true,
      blockingCore: false
    })
  }

  // Transcript retention (VRS-218) — distinct from audio recording
  const transcriptMode = ctx.transcriptRetentionMode
  const transcriptLabel =
    transcriptMode === 'OFF'
      ? 'off (no local transcript storage)'
      : transcriptMode === 'SESSION_ONLY'
        ? 'session only (deleted at service end)'
        : `save locally (${ctx.transcriptRetentionDays}d age prune)`
  results.push({
    id: 'transcript.retention',
    subsystem: 'transcript',
    severity: 'ready',
    title: 'Transcript retention',
    detail: `Mode: ${transcriptLabel}. Committed ASR text only; never uploaded by this path.`,
    configured: transcriptMode !== 'OFF',
    blockingCore: false
  })

  // Timecode
  if (ctx.timecodeConfigured) {
    if (ctx.timecodeLocked === false) {
      results.push({
        id: 'timecode.lock',
        subsystem: 'timecode',
        severity: 'warning',
        title: 'Time code not locked',
        detail: 'Configured time-code source is not locked. Service clock remains authoritative.',
        configured: true,
        blockingCore: false
      })
    } else {
      results.push({
        id: 'timecode.ok',
        subsystem: 'timecode',
        severity: 'ready',
        title: 'Time code',
        detail:
          ctx.timecodeLocked === true
            ? 'Time-code source reports locked.'
            : 'Time-code ingest is configured; lock state unknown.',
        configured: true,
        blockingCore: false
      })
    }
  }

  // Local Control (VRS-237)
  if (ctx.localControlConfigured) {
    if (ctx.localControlListening === false) {
      results.push({
        id: 'local_control.not_listening',
        subsystem: 'local_control',
        severity: 'unavailable',
        title: 'Local Control not listening',
        detail: 'Local Control is enabled but the HTTP/WS server is not listening.',
        configured: true,
        blockingCore: false
      })
    } else {
      results.push({
        id: 'local_control.ok',
        subsystem: 'local_control',
        severity: 'ready',
        title: 'Local Control',
        detail:
          ctx.localControlListening === true
            ? 'Local Control API is listening.'
            : 'Local Control is enabled.',
        configured: true,
        blockingCore: false
      })
    }
  }

  // MIDI (VRS-237)
  if (ctx.midiConfigured) {
    if (ctx.midiCapabilityAllowed === false) {
      results.push({
        id: 'midi.capability',
        subsystem: 'midi',
        severity: 'blocked_for_capability',
        title: 'MIDI not entitled',
        detail: 'MIDI control is enabled but integration.midi is not allowed.',
        capabilityKey: MIDI_INTEGRATION_CAPABILITY,
        configured: true,
        blockingCore: false
      })
    } else if (ctx.midiDeviceIssue) {
      results.push({
        id: 'midi.device',
        subsystem: 'midi',
        severity: 'unavailable',
        title: 'MIDI device issue',
        detail: ctx.midiDeviceIssue,
        capabilityKey: MIDI_INTEGRATION_CAPABILITY,
        configured: true,
        blockingCore: false
      })
    } else {
      results.push({
        id: 'midi.ok',
        subsystem: 'midi',
        severity: 'ready',
        title: 'MIDI control',
        detail: 'MIDI profile is configured.',
        capabilityKey: MIDI_INTEGRATION_CAPABILITY,
        configured: true,
        blockingCore: false
      })
    }
  }

  // Lighting (VRS-237)
  if (ctx.lightingConfigured) {
    if (ctx.lightingCapabilityAllowed === false) {
      results.push({
        id: 'lighting.capability',
        subsystem: 'lighting',
        severity: 'blocked_for_capability',
        title: 'Lighting not entitled',
        detail: 'Lighting control is enabled but integration.lighting is not allowed.',
        capabilityKey: LIGHTING_INTEGRATION_CAPABILITY,
        configured: true,
        blockingCore: false
      })
    } else if (
      ctx.lightingPhase === 'unavailable' ||
      ctx.lightingPhase === 'failed' ||
      ctx.lightingLastError
    ) {
      results.push({
        id: 'lighting.runtime',
        subsystem: 'lighting',
        severity: 'unavailable',
        title: 'Lighting runtime issue',
        detail: ctx.lightingLastError || `Lighting phase: ${ctx.lightingPhase ?? 'unknown'}.`,
        capabilityKey: LIGHTING_INTEGRATION_CAPABILITY,
        configured: true,
        blockingCore: false
      })
    } else {
      results.push({
        id: 'lighting.ok',
        subsystem: 'lighting',
        severity: 'ready',
        title: 'Lighting control',
        detail: `Lighting phase: ${ctx.lightingPhase ?? 'unknown'}.`,
        capabilityKey: LIGHTING_INTEGRATION_CAPABILITY,
        configured: true,
        blockingCore: false
      })
    }
  }

  // Timecode cues (VRS-237)
  if (ctx.timecodeCuesConfigured) {
    if (ctx.timecodeCuesCapabilityAllowed === false) {
      results.push({
        id: 'timecode_cues.capability',
        subsystem: 'timecode_cues',
        severity: 'blocked_for_capability',
        title: 'Cue sequences not entitled',
        detail: 'Time-coded cues are enabled but integration.timecode_cues is not allowed.',
        capabilityKey: TIMECODE_CUES_INTEGRATION_CAPABILITY,
        configured: true,
        blockingCore: false
      })
    } else if (
      ctx.timecodeCuesPhase === 'unavailable' ||
      ctx.timecodeCuesPhase === 'failed' ||
      ctx.timecodeCuesLastError
    ) {
      results.push({
        id: 'timecode_cues.runtime',
        subsystem: 'timecode_cues',
        severity: 'unavailable',
        title: 'Cue scheduler issue',
        detail: ctx.timecodeCuesLastError || `Cue phase: ${ctx.timecodeCuesPhase ?? 'unknown'}.`,
        capabilityKey: TIMECODE_CUES_INTEGRATION_CAPABILITY,
        configured: true,
        blockingCore: false
      })
    } else {
      results.push({
        id: 'timecode_cues.ok',
        subsystem: 'timecode_cues',
        severity: 'ready',
        title: 'Time-coded cues',
        detail: `Cue phase: ${ctx.timecodeCuesPhase ?? 'unknown'}.`,
        capabilityKey: TIMECODE_CUES_INTEGRATION_CAPABILITY,
        configured: true,
        blockingCore: false
      })
    }
  }

  // Output load (cheap heuristic)
  const stageCount = ctx.stageRoutes ? countEnabledRoutes(ctx.stageRoutes) : 0
  const loadScore =
    (ctx.audienceEnabled ? 1 : 0) +
    stageCount +
    (ctx.ndiConfigured ? 2 : 0) +
    (ctx.audioConfigured ? 1 : 0)
  if (loadScore >= 6) {
    results.push({
      id: 'output_load.high',
      subsystem: 'output_load',
      severity: 'warning',
      title: 'High estimated output load',
      detail: `Rough load score ${loadScore} (Audience/Stage/NDI/audio). Watch CPU and drop frames on this machine.`,
      configured: true,
      blockingCore: false
    })
  } else {
    results.push({
      id: 'output_load.ok',
      subsystem: 'output_load',
      severity: 'ready',
      title: 'Estimated output load',
      detail: `Rough load score ${loadScore}.`,
      configured: true,
      blockingCore: false
    })
  }

  // Entitlements summary
  const entitlementDetail = ctx.entitlementSnapshot
    ? summarizeEntitlementSnapshot(ctx.entitlementSnapshot, ctx.nowMs)
    : 'Current decisions are shown above. Starting Service freezes allowed local capabilities for this run (VRS-188).'
  const operational = ctx.entitlementSnapshot
    ? resolveEntitlementOperationalState(ctx.entitlementSnapshot, ctx.nowMs)
    : 'ready'
  const entitlementSeverity: PreflightSeverity =
    operational === 'error' ||
    operational === 'offline' ||
    operational === 'stale' ||
    ctx.entitlementSnapshot?.product.lifecycle === 'expired' ||
    ctx.entitlementSnapshot?.product.lifecycle === 'revoked_device' ||
    ctx.entitlementSnapshot?.product.lifecycle === 'payment_issue' ||
    ctx.entitlementSnapshot?.product.lifecycle === 'quota_limited'
      ? 'warning'
      : 'ready'
  results.push({
    id: 'entitlements.snapshot',
    subsystem: 'entitlements',
    severity: entitlementSeverity,
    title: ctx.entitlementSnapshot
      ? `Entitlements — ${ctx.entitlementSnapshot.product.displayName}`
      : 'Entitlements',
    detail: `${entitlementDetail} Starting Service freezes allowed local capabilities for this run (VRS-188).`,
    configured: true,
    blockingCore: false
  })

  return {
    checkedAtMs: ctx.nowMs,
    results,
    recording: {
      policyDefault: ctx.recordingEnabledDefault,
      retentionDays: ctx.recordingRetentionDays,
      maxGb: ctx.recordingMaxGb,
      usedBytesEstimate: ctx.recordingUsedBytes,
      storageWritable: ctx.recordingStorageWritable
    }
  }
}

export function listAcknowledgeableWarningIds(report: ProductionPreflightReport): string[] {
  return report.results
    .filter(
      (r) =>
        r.severity === 'warning' ||
        r.severity === 'unavailable' ||
        r.severity === 'blocked_for_capability'
    )
    .filter((r) => !r.id.endsWith('.ok'))
    .map((r) => r.id)
}

export function preflightBlocksCore(_report: ProductionPreflightReport): false {
  void _report
  return false
}
