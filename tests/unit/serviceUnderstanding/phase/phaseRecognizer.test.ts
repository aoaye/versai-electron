import {
  createServicePhaseRecognizer,
  matchPhaseFromText,
  mergePhaseCandidates,
  scoreFactualEvent,
  scoreManualAnchor,
  scoreTranscriptSegment,
  servicePhaseInterpretationSchema,
  type PhaseEvidenceSignal
} from '../../../../src/shared/serviceUnderstanding/phase'
import {
  createPhaseRecognizerV1,
  ServicePhaseRecognizerAdapter
} from '../../../../tests/harnesses/serviceUnderstanding/phase/adapter'
import {
  createHeuristicBaselineRecognizer,
  replayFixtureCase,
  runServiceUnderstandingHarness,
  stableStringify,
  buildSyntheticCorpus,
  type ReplayServiceEvent
} from '../../../../tests/harnesses/serviceUnderstanding/replay'

function lifecycleEvent(
  serviceUs: number,
  id: string,
  eventType: 'SERVICE_STARTED' | 'SERVICE_ENDED',
  payload: ReplayServiceEvent['payload']
): ReplayServiceEvent {
  return {
    serviceUs,
    id,
    eventType,
    dataLevel: 'FACTUAL',
    source: 'SYSTEM',
    payload
  }
}

function agendaEvent(
  serviceUs: number,
  id: string,
  title: string,
  itemType: 'song' | 'scripture' | 'other' = 'other',
  itemId = id
): ReplayServiceEvent {
  return {
    serviceUs,
    id,
    eventType: 'AGENDA_ITEM_DISPLAYED',
    dataLevel: 'FACTUAL',
    source: 'OPERATOR',
    payload: {
      payloadVersion: 1,
      itemId,
      itemType,
      title
    }
  }
}

describe('service phase contracts', () => {
  it('accepts a closed-set interpretation payload', () => {
    const parsed = servicePhaseInterpretationSchema.parse({
      phase: 'WORSHIP',
      serviceUs: 1_000_000,
      confidence: 0.8,
      evidenceIds: ['ev-1'],
      scoreComponents: [
        {
          signalKind: 'agendaDisplayed',
          phase: 'WORSHIP',
          weight: 0.8,
          evidenceId: 'ev-1'
        }
      ],
      recognizerVersion: 'phase-recognizer-v1',
      configVersion: 'phase-recognizer-v1-default',
      transitionReason: 'promote'
    })
    expect(parsed.phase).toBe('WORSHIP')
  })

  it('rejects unknown interpretation keys', () => {
    expect(() =>
      servicePhaseInterpretationSchema.parse({
        phase: 'WORSHIP',
        serviceUs: 0,
        confidence: 0.5,
        evidenceIds: [],
        scoreComponents: [],
        recognizerVersion: 'phase-recognizer-v1',
        configVersion: 'phase-recognizer-v1-default',
        transitionReason: null,
        extra: true
      })
    ).toThrow()
  })
})

describe('deterministic evidence scorers', () => {
  it('maps worship keywords and song events', () => {
    expect(matchPhaseFromText('we praise your name in worship')?.phase).toBe('WORSHIP')
    const signals = scoreFactualEvent(
      agendaEvent(0, 'ev-w', 'Opening worship song', 'song', 'item-w')
    )
    expect(signals.some((s) => s.phase === 'WORSHIP')).toBe(true)
    const merged = mergePhaseCandidates(signals, 8)
    expect(merged[0]?.phase).toBe('WORSHIP')
    expect(merged[0]?.evidenceIds).toContain('ev-w')
  })

  it('scores ambiguous transcript as empty (abstain upstream)', () => {
    const signals = scoreTranscriptSegment({
      id: 'seg-ambig',
      startServiceUs: 10_000_000,
      text: 'and then we continue with the next thing',
      confidence: 0.4
    })
    expect(signals).toEqual([])
  })

  it('manual anchors cite the operator evidence id', () => {
    const signals = scoreManualAnchor({
      id: 'anchor-1',
      serviceUs: 50_000_000,
      phase: 'SERMON'
    })
    expect(signals[0]?.evidenceId).toBe('anchor-1')
    expect(signals[0]?.phase).toBe('SERMON')
    expect(signals[0]?.score).toBe(1)
  })
})

describe('service phase temporal FSM', () => {
  it('abstains when candidates conflict within abstention margin', () => {
    const recognizer = createServicePhaseRecognizer({
      enterThreshold: 0.4,
      abstentionMargin: 0.1,
      minDwellUs: 0
    })
    recognizer.reset('conflict')
    const signals: PhaseEvidenceSignal[] = [
      {
        kind: 'transcriptWindow',
        serviceUs: 1_000_000,
        evidenceId: 'a',
        phase: 'WORSHIP',
        score: 0.45
      },
      {
        kind: 'transcriptWindow',
        serviceUs: 1_000_000,
        evidenceId: 'b',
        phase: 'PRAYER',
        score: 0.44
      }
    ]
    const result = recognizer.ingestSignals(1_000_000, signals)
    expect(result.snapshot.phase).toBe('UNCERTAIN')
    expect(result.snapshot.transitionReason).toBe('abstain')
  })

  it('abstains on strong within-margin conflicts (not argmax)', () => {
    const recognizer = createServicePhaseRecognizer({
      enterThreshold: 0.4,
      abstentionMargin: 0.08,
      minDwellUs: 0
    })
    recognizer.reset('strong-conflict')
    const result = recognizer.ingestSignals(1_000_000, [
      {
        kind: 'transcriptWindow',
        serviceUs: 1_000_000,
        evidenceId: 'w',
        phase: 'WORSHIP',
        score: 0.9
      },
      {
        kind: 'transcriptWindow',
        serviceUs: 1_000_000,
        evidenceId: 'p',
        phase: 'PRAYER',
        score: 0.85
      }
    ])
    expect(result.snapshot.phase).toBe('UNCERTAIN')
    expect(result.snapshot.transitionReason).toBe('abstain')
  })

  it('retains named phase through empty / no-match evidence during dwell', () => {
    const recognizer = createServicePhaseRecognizer()
    recognizer.reset('empty-hold')
    recognizer.ingestSignals(0, [
      {
        kind: 'agendaDisplayed',
        serviceUs: 0,
        evidenceId: 'worship',
        phase: 'WORSHIP',
        score: 0.8
      }
    ])
    expect(recognizer.getSnapshot().phase).toBe('WORSHIP')
    expect(recognizer.getSnapshot().evidenceIds).toContain('worship')

    const empty = recognizer.ingestSignals(500_000, [])
    expect(empty.snapshot.phase).toBe('WORSHIP')
    expect(['dwell_hold', 'hysteresis_hold']).toContain(empty.snapshot.transitionReason)
    expect(empty.snapshot.evidenceIds).toContain('worship')

    const unmatched = recognizer.ingestSignals(
      1_000_000,
      scoreTranscriptSegment({
        id: 'seg-ambig',
        startServiceUs: 1_000_000,
        text: 'and then we continue with the next thing',
        confidence: 0.4
      })
    )
    expect(unmatched.snapshot.phase).toBe('WORSHIP')
    expect(unmatched.snapshot.evidenceIds).toContain('worship')
  })

  it('keeps manual-anchor evidence while the anchor is active', () => {
    const recognizer = createServicePhaseRecognizer({
      minDwellUs: 0,
      manualAnchorExpiryUs: 60_000_000
    })
    recognizer.reset('anchor-evidence')
    recognizer.ingestSignals(
      0,
      scoreManualAnchor({ id: 'op-anchor', serviceUs: 0, phase: 'SERMON' }),
      { forceManual: true, manualPhase: 'SERMON' }
    )
    const held = recognizer.ingestSignals(1_000_000, [
      {
        kind: 'agendaDisplayed',
        serviceUs: 1_000_000,
        evidenceId: 'challenger-worship',
        phase: 'WORSHIP',
        score: 0.95
      }
    ])
    expect(held.snapshot.phase).toBe('SERMON')
    expect(held.snapshot.evidenceIds).toEqual(['op-anchor'])
    expect(held.snapshot.evidenceIds).not.toContain('challenger-worship')
  })

  it('does not cite challenger evidence while hysteresis holds the incumbent', () => {
    const recognizer = createServicePhaseRecognizer({
      enterThreshold: 0.4,
      leaveThreshold: 0.25,
      minDwellUs: 10_000_000,
      incumbencyBoost: 0.1
    })
    recognizer.reset('evidence-hold')
    recognizer.ingestSignals(0, [
      {
        kind: 'agendaDisplayed',
        serviceUs: 0,
        evidenceId: 'worship',
        phase: 'WORSHIP',
        score: 0.8
      }
    ])
    const spike = recognizer.ingestSignals(2_000_000, [
      {
        kind: 'transcriptWindow',
        serviceUs: 2_000_000,
        evidenceId: 'spike',
        phase: 'SERMON',
        score: 0.75
      }
    ])
    expect(spike.snapshot.phase).toBe('WORSHIP')
    expect(spike.snapshot.evidenceIds).toContain('worship')
    expect(spike.snapshot.evidenceIds).not.toContain('spike')
  })

  it('holds through dwell and hysteresis against a one-window spike', () => {
    const recognizer = createServicePhaseRecognizer({
      enterThreshold: 0.4,
      leaveThreshold: 0.25,
      minDwellUs: 10_000_000,
      incumbencyBoost: 0.1
    })
    recognizer.reset('dwell')
    recognizer.ingestSignals(0, [
      {
        kind: 'agendaDisplayed',
        serviceUs: 0,
        evidenceId: 'worship',
        phase: 'WORSHIP',
        score: 0.8
      }
    ])
    expect(recognizer.getSnapshot().phase).toBe('WORSHIP')

    const spike = recognizer.ingestSignals(2_000_000, [
      {
        kind: 'transcriptWindow',
        serviceUs: 2_000_000,
        evidenceId: 'spike',
        phase: 'SERMON',
        score: 0.75
      }
    ])
    expect(spike.snapshot.phase).toBe('WORSHIP')
    expect(['dwell_hold', 'hysteresis_hold']).toContain(spike.snapshot.transitionReason)

    const afterDwell = recognizer.ingestSignals(12_000_000, [
      {
        kind: 'agendaDisplayed',
        serviceUs: 12_000_000,
        evidenceId: 'sermon',
        phase: 'SERMON',
        score: 0.85
      }
    ])
    expect(afterDwell.snapshot.phase).toBe('SERMON')
    expect(afterDwell.transition?.reason).toBe('promote')
  })

  it('promotes immediately on manual operator anchors without rewriting signals', () => {
    const recognizer = createServicePhaseRecognizer({ minDwellUs: 60_000_000 })
    recognizer.reset('manual')
    recognizer.ingestSignals(0, [
      {
        kind: 'agendaDisplayed',
        serviceUs: 0,
        evidenceId: 'w',
        phase: 'WORSHIP',
        score: 0.8
      }
    ])
    const factualSignals = scoreFactualEvent(
      agendaEvent(1_000_000, 'still-worship', 'Worship song', 'song')
    )
    const manual = recognizer.ingestSignals(
      1_000_000,
      scoreManualAnchor({ id: 'op-anchor', serviceUs: 1_000_000, phase: 'SERMON' }),
      { forceManual: true, manualPhase: 'SERMON' }
    )
    expect(manual.snapshot.phase).toBe('SERMON')
    expect(manual.snapshot.evidenceIds).toContain('op-anchor')
    expect(manual.transition?.reason).toBe('manual_anchor')
    // Factual scoring still available independently — history not mutated.
    expect(factualSignals[0]?.phase).toBe('WORSHIP')
  })

  it('ignores out-of-order serviceUs without rewinding', () => {
    const recognizer = createServicePhaseRecognizer()
    recognizer.reset('ooo')
    recognizer.ingestSignals(10_000_000, [
      {
        kind: 'serviceLifecycle',
        serviceUs: 10_000_000,
        evidenceId: 'start',
        phase: 'PRE_SERVICE',
        score: 0.7
      }
    ])
    const ignored = recognizer.ingestSignals(5_000_000, [
      {
        kind: 'agendaDisplayed',
        serviceUs: 5_000_000,
        evidenceId: 'late',
        phase: 'WORSHIP',
        score: 0.9
      }
    ])
    expect(ignored.snapshot.phase).toBe('PRE_SERVICE')
    expect(ignored.snapshot.transitionReason).toBe('ignored_out_of_order')
    expect(ignored.transition).toBeNull()
  })

  it('ends service to OTHER via lifecycle signal', () => {
    const recognizer = createServicePhaseRecognizer({ minDwellUs: 0 })
    recognizer.reset('end')
    recognizer.ingestSignals(
      0,
      scoreFactualEvent(
        lifecycleEvent(0, 'start', 'SERVICE_STARTED', {
          payloadVersion: 1,
          startSource: 'EXPLICIT',
          title: 'Service',
          planId: null
        })
      )
    )
    const ended = recognizer.ingestSignals(
      100_000_000,
      scoreFactualEvent(
        lifecycleEvent(100_000_000, 'end', 'SERVICE_ENDED', {
          payloadVersion: 1,
          reason: 'EXPLICIT'
        })
      )
    )
    expect(ended.snapshot.phase).toBe('OTHER')
  })

  it('ends service to OTHER even inside the min-dwell window', () => {
    const recognizer = createServicePhaseRecognizer({ minDwellUs: 60_000_000 })
    recognizer.reset('end-dwell')
    recognizer.ingestSignals(0, [
      {
        kind: 'agendaDisplayed',
        serviceUs: 0,
        evidenceId: 'worship',
        phase: 'WORSHIP',
        score: 0.8
      }
    ])
    const ended = recognizer.ingestSignals(
      500_000,
      scoreFactualEvent(
        lifecycleEvent(500_000, 'end', 'SERVICE_ENDED', {
          payloadVersion: 1,
          reason: 'EXPLICIT'
        })
      )
    )
    expect(ended.snapshot.phase).toBe('OTHER')
    expect(ended.transition?.reason).toBe('service_ended')
  })

  it('ends service to OTHER even while a manual anchor is active', () => {
    const recognizer = createServicePhaseRecognizer({
      minDwellUs: 0,
      manualAnchorExpiryUs: 120_000_000
    })
    recognizer.reset('end-anchor')
    recognizer.ingestSignals(
      0,
      scoreManualAnchor({ id: 'op-anchor', serviceUs: 0, phase: 'SERMON' }),
      { forceManual: true, manualPhase: 'SERMON' }
    )
    const ended = recognizer.ingestSignals(
      1_000_000,
      scoreFactualEvent(
        lifecycleEvent(1_000_000, 'end', 'SERVICE_ENDED', {
          payloadVersion: 1,
          reason: 'EXPLICIT'
        })
      )
    )
    expect(ended.snapshot.phase).toBe('OTHER')
    expect(ended.transition?.reason).toBe('service_ended')
  })
})

describe('phase-recognizer-v1 harness adapter', () => {
  it('replays deterministically (identical prediction sequences)', () => {
    const corpus = buildSyntheticCorpus()
    const fixtureCase = corpus.cases[0]!
    const first = replayFixtureCase(fixtureCase, createPhaseRecognizerV1(), 'disabled')
    const second = replayFixtureCase(fixtureCase, createPhaseRecognizerV1(), 'disabled')
    expect(stableStringify(first.predictions)).toBe(stableStringify(second.predictions))
  })

  it('runs the full harness with phase-recognizer-v1', () => {
    const result = runServiceUnderstandingHarness({
      recognizerId: 'phase-recognizer-v1',
      processingLatencyMode: 'disabled'
    })
    expect(result.report.configuration.recognizerId).toBe('phase-recognizer-v1')
    expect(result.report.metrics.length).toBeGreaterThan(0)
    expect(result.json).toContain('phase-recognizer-v1')
    const again = runServiceUnderstandingHarness({
      recognizerId: 'phase-recognizer-v1',
      processingLatencyMode: 'disabled'
    })
    expect(result.json).toBe(again.json)
  })

  it('keeps heuristic baseline registered alongside phase-recognizer-v1', () => {
    const baseline = runServiceUnderstandingHarness({
      recognizerId: 'heuristic-baseline-v1',
      processingLatencyMode: 'disabled'
    })
    expect(baseline.report.configuration.recognizerId).toBe('heuristic-baseline-v1')
    expect(
      createHeuristicBaselineRecognizer().reset({ caseId: 'x', planSnapshot: null }).accepted
    ).toBe(true)
  })

  it('manual correction tip resolution does not rewrite FACTUAL event ids', () => {
    const adapter = new ServicePhaseRecognizerAdapter()
    adapter.reset({ caseId: 'corr', planSnapshot: null })
    adapter.ingestCorrection({
      id: 'seg-fixed',
      startServiceUs: 25_000_000,
      text: 'today the sermon message continues',
      supersedesSegmentId: 'seg-wrong'
    })
    expect(adapter.resolveTip('seg-wrong')).toBe('seg-fixed')
    expect(adapter.resolveTip('seg-fixed')).toBe('seg-fixed')
  })
})
