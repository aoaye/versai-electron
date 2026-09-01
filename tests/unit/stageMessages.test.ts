import { applyStageMessageCommand, messageForProfile } from '../../src/shared/stageMessages'
import {
  buildStagePayloadForRoute,
  type OutputSnapshot
} from '../../src/renderer/src/utils/outputPayloads'
import {
  defaultDisplayTemplateAssignments,
  normaliseDisplayTemplates
} from '../../src/shared/displayTemplates'
import { PRIMARY_STAGE_ROUTE_ID } from '../../src/shared/stageRoutes'
import { defaultStageProfileLibrary } from '../../src/shared/stageProfiles'

const baseSnapshot: OutputSnapshot = {
  isBlackout: false,
  isLogoOnly: false,
  isClear: false,
  liveOutputText: 'Live lyric',
  liveSlideId: 's1',
  liveSlides: [{ id: 's1', text: 'Live lyric' }],
  isTimerActive: false,
  countdownTimeLeft: 0,
  defaultTransition: 'fade',
  defaultTransitionDuration: 300,
  displayTemplates: normaliseDisplayTemplates(undefined),
  displayTemplateAssignments: defaultDisplayTemplateAssignments(),
  stageProfiles: defaultStageProfileLibrary(),
  currentTime: new Date('2026-09-01T12:00:00.000Z')
}

describe('stage messages + multi-route payloads', () => {
  it('targets one profile and expires by service clock', () => {
    const message = applyStageMessageCommand(
      null,
      {
        type: 'post',
        text: 'Cue band',
        targetProfileIds: ['builtin:stage-confidence'],
        expiresInSec: 10
      },
      0,
      'msg:1'
    )
    expect(messageForProfile(message, 'builtin:stage-confidence', 5_000)).toBe('Cue band')
    expect(messageForProfile(message, 'builtin:other', 5_000)).toBeNull()
    expect(messageForProfile(message, 'builtin:stage-confidence', 10_000)).toBeNull()
  })

  it('builds independent payloads for two routes with different profiles', () => {
    const library = defaultStageProfileLibrary()
    const confidence = library.profiles.find((p) => p.id === 'builtin:stage-confidence')!
    const production = library.profiles.find((p) => p.id === 'builtin:production')!
    expect(production.widgets.some((w) => w.type === 'operator_message')).toBe(true)

    const routeA = {
      id: PRIMARY_STAGE_ROUTE_ID,
      name: 'Stage A',
      profileId: confidence.id,
      enabled: true,
      bindingStatus: 'available' as const
    }
    const routeB = {
      id: 'route:aux-2',
      name: 'Stage B',
      profileId: production.id,
      enabled: true,
      bindingStatus: 'available' as const
    }

    const runtime = {
      countdownDisplay: { isActive: true, secondsLeft: 42, state: 'running' as const },
      message: applyStageMessageCommand(
        null,
        { type: 'post', text: 'Only A', targetProfileIds: [confidence.id] },
        1000,
        'msg:a'
      ),
      serviceMs: 1000
    }

    const poisoned: OutputSnapshot = {
      ...baseSnapshot,
      operatorMessage: 'LEAKED_SNAPSHOT_MESSAGE'
    }

    const payloadA = buildStagePayloadForRoute(poisoned, routeA, runtime)
    const payloadB = buildStagePayloadForRoute(poisoned, routeB, runtime)

    expect(payloadA.routeId).toBe(PRIMARY_STAGE_ROUTE_ID)
    expect(payloadB.routeId).toBe('route:aux-2')
    expect(payloadA.stageProfile.id).toBe(confidence.id)
    expect(payloadB.stageProfile.id).toBe(production.id)
    expect(payloadA.countdownTimeLeft).toBe(42)
    expect(payloadB.countdownTimeLeft).toBe(42)
    const msgWidgetA = confidence.widgets.find((w) => w.type === 'operator_message')
    const msgWidgetB = production.widgets.find((w) => w.type === 'operator_message')!
    if (msgWidgetA) {
      expect(payloadA.widgetData[msgWidgetA.id]).toEqual(
        expect.objectContaining({ status: 'live', value: 'Only A' })
      )
    }
    expect(payloadB.widgetData[msgWidgetB.id]?.status).not.toBe('live')
    expect(JSON.stringify(payloadB.widgetData)).not.toContain('LEAKED_SNAPSHOT_MESSAGE')
    expect(JSON.stringify(payloadB.widgetData)).not.toContain('Only A')
  })

  it('four synthetic route payloads stay independent of audience baseline fields', () => {
    const routes = Array.from({ length: 4 }, (_, i) => ({
      id: i === 0 ? PRIMARY_STAGE_ROUTE_ID : `route:aux-${i + 1}`,
      name: `Stage ${i + 1}`,
      profileId: 'builtin:stage-confidence',
      enabled: true,
      bindingStatus: 'available' as const
    }))
    const started = performance.now()
    const payloads = routes.map((route) =>
      buildStagePayloadForRoute(baseSnapshot, route, {
        countdownDisplay: { isActive: false, secondsLeft: 0, state: 'idle' },
        message: null,
        serviceMs: null
      })
    )
    const elapsedMs = performance.now() - started
    expect(payloads).toHaveLength(4)
    expect(new Set(payloads.map((p) => p.routeId)).size).toBe(4)
    // Synthetic budget: building four Stage payloads must stay well under 50ms on CI.
    expect(elapsedMs).toBeLessThan(50)
  })
})
