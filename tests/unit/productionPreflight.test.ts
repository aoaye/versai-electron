import {
  buildProductionPreflightReport,
  listAcknowledgeableWarningIds,
  preflightBlocksCore,
  type ProductionPreflightContext
} from '../../src/shared/preflight'
import { STAGE_ROUTE_FORMAT_VERSION, PRIMARY_STAGE_ROUTE_ID } from '../../src/shared/stageRoutes'
import { NDI_INTEGRATION_CAPABILITY } from '../../src/shared/ndi'
import { STAGE_MULTI_PROFILE_CAPABILITY } from '../../src/shared/stageProfiles'

function baseCtx(overrides?: Partial<ProductionPreflightContext>): ProductionPreflightContext {
  return {
    nowMs: 1,
    stageRoutes: {
      formatVersion: STAGE_ROUTE_FORMAT_VERSION,
      routes: [
        {
          id: PRIMARY_STAGE_ROUTE_ID,
          name: 'Stage',
          profileId: 'builtin:stage-confidence',
          enabled: true,
          displayId: 1,
          bindingStatus: 'available'
        }
      ]
    },
    stageEnabled: true,
    audienceDisplayAssigned: true,
    audienceEnabled: true,
    ndiConfigured: false,
    ndiStatus: null,
    audioConfigured: false,
    audioStatus: null,
    recordingEnabledDefault: false,
    recordingRetentionDays: 30,
    recordingMaxGb: 20,
    recordingUsedBytes: null,
    recordingStorageWritable: true,
    transcriptRetentionMode: 'OFF',
    transcriptRetentionDays: 30,
    timecodeConfigured: false,
    timecodeLocked: null,
    localControlConfigured: false,
    localControlListening: null,
    midiConfigured: false,
    midiCapabilityAllowed: null,
    midiDeviceIssue: null,
    lightingConfigured: false,
    lightingCapabilityAllowed: null,
    lightingPhase: null,
    lightingLastError: null,
    timecodeCuesConfigured: false,
    timecodeCuesCapabilityAllowed: null,
    timecodeCuesPhase: null,
    timecodeCuesLastError: null,
    decisions: {},
    ...overrides
  }
}

describe('production preflight catalogue (VRS-182)', () => {
  it('never reports blockingCore', () => {
    const report = buildProductionPreflightReport(
      baseCtx({
        audienceDisplayAssigned: false,
        ndiConfigured: true,
        decisions: {
          [NDI_INTEGRATION_CAPABILITY]: {
            outcome: 'DENIED',
            reason: 'not_entitled',
            key: NDI_INTEGRATION_CAPABILITY,
            limit: null,
            remaining: null,
            detail: ''
          }
        }
      })
    )
    expect(preflightBlocksCore(report)).toBe(false)
    expect(report.results.every((r) => r.blockingCore === false)).toBe(true)
  })

  it('warns when Audience display is unassigned', () => {
    const report = buildProductionPreflightReport(baseCtx({ audienceDisplayAssigned: false }))
    expect(report.results.some((r) => r.id === 'displays.audience.unassigned')).toBe(true)
  })

  it('marks multi Stage routes blocked_for_capability without entitlement', () => {
    const report = buildProductionPreflightReport(
      baseCtx({
        stageRoutes: {
          formatVersion: STAGE_ROUTE_FORMAT_VERSION,
          routes: [
            {
              id: PRIMARY_STAGE_ROUTE_ID,
              name: 'A',
              profileId: 'p',
              enabled: true,
              displayId: 1,
              bindingStatus: 'available'
            },
            {
              id: 'route:aux-2',
              name: 'B',
              profileId: 'p',
              enabled: true,
              displayId: 2,
              bindingStatus: 'available'
            }
          ]
        },
        decisions: {}
      })
    )
    const hit = report.results.find((r) => r.id === 'stage.routes.multi_blocked')
    expect(hit?.severity).toBe('blocked_for_capability')
    expect(hit?.capabilityKey).toBe(STAGE_MULTI_PROFILE_CAPABILITY)
  })

  it('lists acknowledgeable warning ids for proceed-with-warnings', () => {
    const report = buildProductionPreflightReport(
      baseCtx({
        audienceDisplayAssigned: false,
        recordingStorageWritable: false
      })
    )
    const ids = listAcknowledgeableWarningIds(report)
    expect(ids).toEqual(
      expect.arrayContaining(['displays.audience.unassigned', 'recording.storage'])
    )
    expect(ids.every((id) => !id.endsWith('.ok'))).toBe(true)
  })

  it('includes transcript retention in the catalogue', () => {
    const report = buildProductionPreflightReport(
      baseCtx({ transcriptRetentionMode: 'SESSION_ONLY', transcriptRetentionDays: 7 })
    )
    const row = report.results.find((r) => r.id === 'transcript.retention')
    expect(row).toBeDefined()
    expect(row!.subsystem).toBe('transcript')
    expect(row!.detail).toMatch(/session only/i)
  })

  it('reports local_control / midi / lighting / timecode_cues severities (VRS-237)', () => {
    const report = buildProductionPreflightReport(
      baseCtx({
        localControlConfigured: true,
        localControlListening: false,
        midiConfigured: true,
        midiCapabilityAllowed: false,
        lightingConfigured: true,
        lightingCapabilityAllowed: true,
        lightingPhase: 'failed',
        lightingLastError: 'adapter crash',
        timecodeCuesConfigured: true,
        timecodeCuesCapabilityAllowed: true,
        timecodeCuesPhase: 'armed',
        timecodeCuesLastError: null,
        timecodeConfigured: true,
        timecodeLocked: false
      })
    )
    expect(report.results.find((r) => r.id === 'local_control.not_listening')?.severity).toBe(
      'unavailable'
    )
    expect(report.results.find((r) => r.id === 'midi.capability')?.severity).toBe(
      'blocked_for_capability'
    )
    expect(report.results.find((r) => r.id === 'lighting.runtime')?.severity).toBe('unavailable')
    expect(report.results.find((r) => r.id === 'timecode_cues.ok')?.severity).toBe('ready')
    expect(report.results.find((r) => r.id === 'timecode.lock')?.severity).toBe('warning')
    expect(preflightBlocksCore(report)).toBe(false)
  })
})
