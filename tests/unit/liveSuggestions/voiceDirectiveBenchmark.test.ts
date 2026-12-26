import {
  compareFilteredVsUnfiltered,
  createCachedExampleSimilarityClassifier,
  createExplicitRulesClassifier,
  runVoiceDirectiveReplay,
  VOICE_DIRECTIVE_CORPUS,
  type ShadowModeClassifier
} from '../../../src/shared/liveSuggestions/voiceDirectiveBenchmark'

describe('VRS-461 shadow-mode voice directive benchmark', () => {
  test('explicit rules replay produces zero false activations and suppresses duplicates', () => {
    const rules = createExplicitRulesClassifier()
    const report = runVoiceDirectiveReplay(VOICE_DIRECTIVE_CORPUS, rules, {
      windowDurationHours: 1
    })

    expect(report.totalExamples).toBe(VOICE_DIRECTIVE_CORPUS.length)
    expect(report.falseActivations).toBe(0)
    expect(report.falseActivationsPerHour).toBe(0)
    // Rules miss compound and self-corrected directives by design (documented gap motivating VRS-461).
    expect(report.outcomes.find((o) => o.id === 'compound-verse-amp')?.miss).toBe(true)
    expect(report.outcomes.find((o) => o.id === 'pos-next-verse')?.intentCorrect).toBe(true)
    expect(report.outcomes.find((o) => o.id === 'pos-switch-translation')?.slotCorrect).toBe(true)
    expect(report.outcomes.find((o) => o.id === 'quoted-person')?.decision).toBe('abstain')
    expect(report.outcomes.find((o) => o.id === 'negated-dont-next')?.decision).toBe('abstain')
    expect(report.outcomes.find((o) => o.id === 'commentary-prev-chapter')?.decision).toBe(
      'abstain'
    )

    // Duplicate suppression via VoiceNavigationCueGuard.
    const dupes = [
      { ...VOICE_DIRECTIVE_CORPUS[0]!, id: 'dup-1', utteranceId: 'same', elapsedMs: 0 },
      { ...VOICE_DIRECTIVE_CORPUS[0]!, id: 'dup-2', utteranceId: 'same', elapsedMs: 300 }
    ]
    const dupeReport = runVoiceDirectiveReplay(dupes, rules, { windowDurationHours: 1 })
    expect(dupeReport.suppressedCount).toBe(1)
    expect(dupeReport.outcomes[1]!.suppressedByGuard).toBe(true)
  })

  test('cached intent-example similarity routes weak matches to abstain and uncertain ones to suggest', () => {
    const similarity = createCachedExampleSimilarityClassifier({
      executeThreshold: 0.75,
      suggestThreshold: 0.3
    })
    const report = runVoiceDirectiveReplay(VOICE_DIRECTIVE_CORPUS, similarity, {
      windowDurationHours: 1
    })

    expect(report.suggestedCount).toBeGreaterThanOrEqual(1)
    const weak = runVoiceDirectiveReplay(
      [
        {
          id: 'weak-noise',
          category: 'negative',
          utterance: 'good morning church welcome coffee fellowship hall',
          elapsedMs: 0,
          isScriptureLive: true,
          liveScriptureRef: 'Psalm 23:1',
          expected: null
        }
      ],
      similarity,
      { windowDurationHours: 1 }
    )
    expect(weak.falseActivations).toBe(0)
    expect(weak.outcomes[0]!.decision).toBe('abstain')
  })

  test('compareFilteredVsUnfiltered exposes misses introduced and false activations prevented', () => {
    const unfiltered: ShadowModeClassifier = {
      id: 'mock-unfiltered-slm',
      description: 'Mock unfiltered SLM',
      classify: (ex) =>
        ex.id === 'compound-verse-amp' || ex.id === 'quoted-person'
          ? {
              decision: 'execute_shadow',
              intent: ex.expected ?? { type: 'next_verse' },
              confidence: 0.85,
              reason: 'unfiltered_slm'
            }
          : { decision: 'abstain', intent: null, confidence: 0.1, reason: 'abstain' }
    }
    const filtered: ShadowModeClassifier = {
      id: 'mock-filtered-slm',
      description: 'Mock pre-filtered SLM',
      classify: () => ({ decision: 'abstain', intent: null, confidence: 0, reason: 'prefiltered' })
    }

    const unfilteredReport = runVoiceDirectiveReplay(VOICE_DIRECTIVE_CORPUS, unfiltered, {
      windowDurationHours: 1
    })
    const filteredReport = runVoiceDirectiveReplay(VOICE_DIRECTIVE_CORPUS, filtered, {
      windowDurationHours: 1
    })
    const diff = compareFilteredVsUnfiltered(unfilteredReport, filteredReport)

    expect(diff.missesIntroducedByFilter).toContain('compound-verse-amp')
    expect(diff.falseActivationsPreventedByFilter).toContain('quoted-person')
  })

  test('unrecognized translation abstains without corrupting cooldown, and guard handles non-rule classifiers', () => {
    const rules = createExplicitRulesClassifier()
    const seq = [
      {
        id: 'unknown-tr',
        category: 'negative' as const,
        utterance: 'Show that in the Klingon version',
        elapsedMs: 10_000,
        isScriptureLive: true,
        liveScriptureRef: 'John 3:16',
        expected: null
      },
      {
        id: 'valid-immediately-after',
        category: 'positive' as const,
        utterance: 'Next verse',
        elapsedMs: 10_200,
        isScriptureLive: true,
        liveScriptureRef: 'John 3:16',
        expected: { type: 'next_verse' as const }
      }
    ]
    const ruleReport = runVoiceDirectiveReplay(seq, rules, { windowDurationHours: 1 })
    expect(ruleReport.outcomes[0]!.decision).toBe('abstain')
    expect(ruleReport.outcomes[1]!.intentCorrect).toBe(true)
    expect(ruleReport.outcomes[1]!.suppressedByGuard).toBe(false)

    // Non-rule classifier duplicate suppression & useGuard: false bypass.
    const alwaysTrigger: ShadowModeClassifier = {
      id: 'always-trigger',
      description: 'Test classifier',
      classify: () => ({
        decision: 'execute_shadow',
        intent: { type: 'next_verse' },
        confidence: 0.99,
        reason: 'test'
      })
    }
    const rapid = [
      { ...VOICE_DIRECTIVE_CORPUS[0]!, id: 'r1', utteranceId: 'u1', elapsedMs: 0 },
      { ...VOICE_DIRECTIVE_CORPUS[0]!, id: 'r2', utteranceId: 'u2', elapsedMs: 200 }
    ]
    expect(runVoiceDirectiveReplay(rapid, alwaysTrigger).suppressedCount).toBe(1)
    expect(runVoiceDirectiveReplay(rapid, alwaysTrigger, { useGuard: false }).suppressedCount).toBe(
      0
    )

    // Empty corpus edge case.
    const empty = runVoiceDirectiveReplay([], rules)
    expect(empty.totalExamples).toBe(0)
    expect(empty.falseActivations).toBe(0)
    expect(empty.cpuTimeMs).toBeGreaterThanOrEqual(0)
  })
})
