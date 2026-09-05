import {
  PRODUCTION_CONTROL_REGISTRY_VERSION,
  assertFeedbackDerivedFromState,
  assertRegistryInvariants,
  buildProductionAvailabilitySnapshot,
  buildProductionControlRegistry,
  buildV1ProductionCommands,
  buildV1ProductionEvents,
  buildV1ProductionQueries,
  coreFreeEntriesWhenAutomationDegraded,
  cueTriggerUsesServiceTimeAuthority,
  deriveProductionFeedback,
  describeFailureKinds,
  getProductionCommand,
  internalFailure,
  isCueDue,
  listProductionCommandIds,
  manualCommandsRemainAuthoritative,
  ProductionIdempotencyCache,
  rememberIdempotentResult,
  resolveProductionTarget,
  successFromDomainAction,
  timeoutFailure,
  validateProductionCommandRequest,
  validateProductionCue,
  type ProductionCommandDefinition,
  type ProductionCommandRequest,
  type ProductionStateSnapshot
} from '../../../src/shared/productionControl'

function snapshot(over?: Partial<ProductionStateSnapshot>): ProductionStateSnapshot {
  return {
    atMs: 1_700_000_000_000,
    serviceRunId: 'run-1',
    liveItemId: 'item-1',
    liveSlideId: 'slide-1',
    previewItemId: 'item-1',
    previewSlideId: 'slide-1',
    outputMode: 'live',
    agendaItemIds: ['item-1', 'item-2'],
    slideIdsByItem: { 'item-1': ['slide-1', 'slide-2'], 'item-2': ['slide-3'] },
    sectionIds: ['section-a'],
    timerIds: ['timer-1'],
    outputIds: ['audience', 'stage'],
    capabilityAllowed: {
      'core.live.clear': true,
      'core.live.blackout': true,
      'core.live.logo': true,
      'core.live.manual_navigation': true
    },
    automationAvailable: true,
    serviceTimeUs: 5_000_000,
    lightingArmed: false,
    lightingPhase: 'disarmed',
    lightingLastError: null,
    cueArmed: false,
    cuePhase: 'disarmed',
    cueLastError: null,
    ...over
  }
}

function request(over?: Partial<ProductionCommandRequest>): ProductionCommandRequest {
  return {
    commandId: 'live.take',
    params: {},
    target: { kind: 'none', id: null },
    idempotencyKey: 'idem-1',
    correlationId: 'corr-1',
    source: 'local_api',
    issuedAtMs: 1_700_000_000_000,
    cancelTokenId: null,
    ...over
  }
}

const softCommand: ProductionCommandDefinition = {
  id: 'fixture.soft_action',
  kind: 'command',
  title: 'Soft fixture',
  description: 'Non–Core-Free command for automation-degraded tests',
  params: [],
  targetKinds: ['none'],
  capabilityKey: 'ai.local.transcription',
  liveSafetyClass: 'safe',
  idempotency: 'none',
  repeatable: true,
  domainAction: null,
  emitsFacts: []
}

function registryWithSoftCommand(): ReturnType<typeof buildProductionControlRegistry> {
  return buildProductionControlRegistry({
    commands: [...buildV1ProductionCommands(), softCommand],
    queries: buildV1ProductionQueries(),
    events: buildV1ProductionEvents()
  })
}

describe('production control registry', () => {
  it('builds a versioned catalogue with unique command ids and Core Free live commands', () => {
    const registry = buildProductionControlRegistry()
    expect(registry.version).toBe(PRODUCTION_CONTROL_REGISTRY_VERSION)
    expect(() => assertRegistryInvariants(registry)).not.toThrow()
    const ids = listProductionCommandIds(registry)
    expect(ids).toEqual(
      expect.arrayContaining([
        'live.take',
        'live.next',
        'live.previous',
        'live.clear',
        'live.blackout',
        'live.logo',
        'agenda.select_item',
        'timer.start',
        'service.start'
      ])
    )
    expect(new Set(ids).size).toBe(ids.length)
    expect(getProductionCommand(registry, 'live.take')?.domainAction).toBe('take')
    expect(getProductionCommand(registry, 'live.take')?.idempotency).toBe('required')
  })

  it('exposes the full failure taxonomy including timeout and internal factories', () => {
    expect(describeFailureKinds()).toEqual([
      'validation',
      'capability',
      'target',
      'state',
      'rate',
      'timeout',
      'cancellation',
      'internal'
    ])
    expect(
      timeoutFailure({ commandId: 'x', correlationId: 'c', idempotencyKey: null, completedAtMs: 1 })
        .kind
    ).toBe('timeout')
    expect(
      internalFailure({
        commandId: 'x',
        correlationId: 'c',
        idempotencyKey: null,
        completedAtMs: 1
      }).kind
    ).toBe('internal')
  })
})

describe('validateProductionCommandRequest', () => {
  const registry = buildProductionControlRegistry()

  it('rejects unknown commands and malformed params', () => {
    const unknown = validateProductionCommandRequest({
      registry,
      request: request({ commandId: 'live.nope' }),
      snapshot: snapshot()
    })
    expect(unknown).toMatchObject({ ok: false, kind: 'validation', code: 'unknown_command' })

    const badParam = validateProductionCommandRequest({
      registry,
      request: request({
        commandId: 'timer.start',
        target: { kind: 'timer', id: 'timer-1' },
        params: { durationSec: 'nope' },
        idempotencyKey: null
      }),
      snapshot: snapshot()
    })
    expect(badParam).toMatchObject({ ok: false, kind: 'validation', code: 'param_type' })
  })

  it('requires idempotency keys for non-repeatable commands and replays duplicates', () => {
    const missing = validateProductionCommandRequest({
      registry,
      request: request({ idempotencyKey: null }),
      snapshot: snapshot()
    })
    expect(missing).toMatchObject({
      ok: false,
      kind: 'validation',
      code: 'idempotency_key_required'
    })

    const cache = new ProductionIdempotencyCache()
    const firstOk = validateProductionCommandRequest({
      registry,
      request: request(),
      snapshot: snapshot(),
      idempotency: cache
    })
    expect(firstOk).toMatchObject({ ok: true })
    if (!('definition' in firstOk)) throw new Error('expected definition')

    const completed = successFromDomainAction({
      commandId: 'live.take',
      correlationId: 'corr-1',
      idempotencyKey: 'idem-1',
      domainAction: 'take',
      detail: 'taken',
      completedAtMs: 1
    })
    rememberIdempotentResult(cache, request(), completed)

    const replay = validateProductionCommandRequest({
      registry,
      request: request({ correlationId: 'corr-2' }),
      snapshot: snapshot(),
      idempotency: cache,
      nowMs: 99
    })
    expect(replay).toMatchObject({
      ok: true,
      replayed: true,
      correlationId: 'corr-2',
      domainAction: 'take'
    })
  })

  it('fails stale targets, denied/unknown capabilities, cancelled, and rate-limited requests', () => {
    expect(
      validateProductionCommandRequest({
        registry,
        request: request({
          commandId: 'agenda.select_item',
          target: { kind: 'agenda_item', id: 'missing' },
          idempotencyKey: null
        }),
        snapshot: snapshot()
      })
    ).toMatchObject({ ok: false, kind: 'target', code: 'target_stale_or_missing' })

    expect(
      validateProductionCommandRequest({
        registry,
        request: request({ commandId: 'live.clear', idempotencyKey: null }),
        snapshot: snapshot({ capabilityAllowed: { 'core.live.clear': false } })
      })
    ).toMatchObject({ ok: false, kind: 'capability', code: 'capability_denied' })

    expect(
      validateProductionCommandRequest({
        registry,
        request: request({ commandId: 'live.clear', idempotencyKey: null }),
        snapshot: snapshot({ capabilityAllowed: {} })
      })
    ).toMatchObject({ ok: false, kind: 'capability', code: 'capability_unknown' })

    expect(
      validateProductionCommandRequest({
        registry,
        request: request({ cancelTokenId: 'tok-1' }),
        snapshot: snapshot(),
        cancelledTokens: new Set(['tok-1'])
      })
    ).toMatchObject({ ok: false, kind: 'cancellation', code: 'cancelled' })

    expect(
      validateProductionCommandRequest({
        registry,
        request: request(),
        snapshot: snapshot(),
        rateLimited: true
      })
    ).toMatchObject({ ok: false, kind: 'rate', code: 'rate_limited' })
  })

  it('allows Core Free automation sources when degraded but denies soft commands', () => {
    const softRegistry = registryWithSoftCommand()
    const degraded = snapshot({
      automationAvailable: false,
      capabilityAllowed: {
        'core.live.manual_navigation': true,
        'ai.local.transcription': true
      }
    })

    expect(
      validateProductionCommandRequest({
        registry: softRegistry,
        request: request({ idempotencyKey: 'take-1' }),
        snapshot: degraded
      })
    ).toMatchObject({ ok: true })

    expect(
      validateProductionCommandRequest({
        registry: softRegistry,
        request: request({
          commandId: 'fixture.soft_action',
          idempotencyKey: null,
          source: 'local_api'
        }),
        snapshot: degraded
      })
    ).toMatchObject({ ok: false, kind: 'state', code: 'automation_unavailable' })

    expect(
      validateProductionCommandRequest({
        registry: softRegistry,
        request: request({
          commandId: 'fixture.soft_action',
          idempotencyKey: null,
          source: 'manual'
        }),
        snapshot: degraded
      })
    ).toMatchObject({ ok: true })
  })
})

describe('targets and availability', () => {
  it('resolves known targets and rejects none-with-id', () => {
    const ok = resolveProductionTarget({ kind: 'slide', id: 'slide-2' }, ['slide'], snapshot())
    expect(ok).toEqual({ ok: true, target: { kind: 'slide', id: 'slide-2' } })

    const bad = resolveProductionTarget({ kind: 'none', id: 'x' }, ['none'], snapshot())
    expect(bad).toMatchObject({ ok: false, failure: { code: 'target_none_must_be_null' } })
  })

  it('keeps Core Free entries usable when automation is degraded', () => {
    const registry = buildProductionControlRegistry()
    const availability = buildProductionAvailabilitySnapshot(
      registry,
      snapshot({ automationAvailable: false })
    )
    expect(availability.automationAvailable).toBe(false)
    const take = availability.entries.find((entry) => entry.commandId === 'live.take')
    expect(take?.manualAlwaysAvailable).toBe(true)
    expect(take?.available).toBe(true)
    expect(manualCommandsRemainAuthoritative(availability)).toBe(true)
    expect(coreFreeEntriesWhenAutomationDegraded(availability).length).toBeGreaterThan(0)
  })
})

describe('feedback and cues', () => {
  it('derives feedback from state and rejects non-derived feedback', () => {
    const registry = buildProductionControlRegistry()
    const values = deriveProductionFeedback(registry.events, snapshot())
    expect(values.find((value) => value.eventId === 'feedback.output_mode')?.value).toBe('live')
    expect(assertFeedbackDerivedFromState(registry.events, values)).toEqual({ ok: true })
    expect(
      assertFeedbackDerivedFromState(registry.events, [
        { eventId: 'feedback.unknown', value: 1, stateAtMs: 1, correlationHint: null }
      ])
    ).toMatchObject({ ok: false, code: 'feedback_unknown_event' })
  })

  it('validates cues against registry commands and service/mapped triggers', () => {
    const registry = buildProductionControlRegistry()
    const ids = new Set(listProductionCommandIds(registry))
    const ok = validateProductionCue({
      id: 'cue-1',
      title: 'Take at 10s',
      commandId: 'live.take',
      trigger: { kind: 'service_time', serviceUs: 10_000_000 },
      idempotencyKey: 'cue-idem-1',
      knownCommandIds: ids
    })
    expect(ok.ok).toBe(true)
    if (!ok.ok) throw new Error('expected cue')
    expect(cueTriggerUsesServiceTimeAuthority(ok.cue.trigger)).toBe(true)
    expect(isCueDue({ ...ok.cue, armState: 'armed' }, 10_000_000)).toBe(true)
    expect(isCueDue({ ...ok.cue, armState: 'armed' }, 9_000_000)).toBe(false)

    const mapped = validateProductionCue({
      id: 'cue-2',
      title: 'Mapped',
      commandId: 'live.take',
      trigger: {
        kind: 'mapped_external',
        observationId: 'obs-1',
        mappedServiceUs: 1_000,
        uncertaintyUs: 100
      },
      idempotencyKey: 'cue-idem-2',
      knownCommandIds: ids
    })
    expect(mapped.ok).toBe(true)
    if (!mapped.ok) throw new Error('expected mapped cue')
    expect(cueTriggerUsesServiceTimeAuthority(mapped.cue.trigger)).toBe(true)

    expect(
      validateProductionCue({
        id: 'cue-3',
        title: 'Bad',
        commandId: 'live.unknown',
        trigger: { kind: 'service_time', serviceUs: 1 },
        idempotencyKey: 'x',
        knownCommandIds: ids
      })
    ).toMatchObject({ ok: false, code: 'cue_unknown_command' })
  })
})
