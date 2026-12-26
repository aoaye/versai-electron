import { getSqlite } from '../../../src/db/db'
import {
  dismissLearnedPattern,
  evaluateQuietLivePatternHint,
  listLearnedPatterns,
  overrideLearnedPattern,
  projectLearnedPatternsForRun,
  purgeLearnedPatternEvidenceForRun,
  recordLearnedPatternObservation
} from '../../../src/main/knowledgeGraph/learnedPatternsRepository'
import {
  classifyRecencyBucket,
  computeSeasonalDecayScore
} from '../../../src/shared/serviceReview/learnedPatterns'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'

describe('VRS-464 learned service patterns & quiet live hint gating', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: false })
  })

  afterEach(closeActiveTestDatabase)

  test('preference shift closes valid_until without erasing retained history', () => {
    const t1 = Date.parse('2026-10-01T10:00:00Z')
    const t2 = Date.parse('2026-11-01T10:00:00Z')

    const first = recordLearnedPatternObservation({
      kind: 'speaker_translation',
      subjectKey: 'person-pastor-1',
      subjectLabel: 'Pastor Sam',
      valueKey: 'KJV',
      valueLabel: 'KJV',
      evidence: { serviceRunId: 'run-1', label: 'Oct 1 Service', observedAtMs: t1 },
      nowMs: t1
    })
    expect(first.validUntil).toBeNull()

    const shifted = recordLearnedPatternObservation({
      kind: 'speaker_translation',
      subjectKey: 'person-pastor-1',
      subjectLabel: 'Pastor Sam',
      valueKey: 'NIV',
      valueLabel: 'NIV',
      evidence: { serviceRunId: 'run-2', label: 'Nov 1 Service', observedAtMs: t2 },
      nowMs: t2
    })
    expect(shifted.validUntil).toBeNull()

    const activeOnly = listLearnedPatterns({ includeHistorical: false, includeDismissed: false })
    expect(activeOnly).toHaveLength(1)
    expect(activeOnly[0]!.valueKey).toBe('NIV')

    const withHistory = listLearnedPatterns({ includeHistorical: true, includeDismissed: false })
    expect(withHistory).toHaveLength(2)
    const closedPrior = withHistory.find((p) => p.valueKey === 'KJV')
    expect(closedPrior?.validUntil).toBe(t2)
  })

  test('recency bucketing and seasonal recurrence decay scoring', () => {
    const now = Date.parse('2026-12-24T10:00:00Z')
    expect(classifyRecencyBucket(Date.parse('2026-12-20T10:00:00Z'), now)).toBe('active')
    expect(classifyRecencyBucket(Date.parse('2026-12-01T10:00:00Z'), now)).toBe('recent_weeks')
    expect(classifyRecencyBucket(Date.parse('2026-06-01T10:00:00Z'), now)).toBe('archive')

    const seasonalPriorYear = computeSeasonalDecayScore([Date.parse('2025-12-22T10:00:00Z')], now)
    const offSeasonPriorYear = computeSeasonalDecayScore([Date.parse('2025-07-01T10:00:00Z')], now)
    expect(seasonalPriorYear).toBeGreaterThan(offSeasonPriorYear)
    expect(seasonalPriorYear).toBeGreaterThanOrEqual(0.65)
  })

  test('override and immediate dismissal persist across re-observations and suppress live hints', () => {
    const now = Date.parse('2026-12-20T10:00:00Z')
    const rec = recordLearnedPatternObservation({
      kind: 'speaker_translation',
      subjectKey: 'person-pastor-1',
      subjectLabel: 'Pastor Sam',
      valueKey: 'KJV',
      valueLabel: 'KJV',
      evidence: { serviceRunId: 'run-1', label: 'Dec 20 Service', observedAtMs: now },
      nowMs: now
    })

    // Uncertain or unknown speaker produces NO hint.
    expect(
      evaluateQuietLivePatternHint({
        activeSpeakerPersonId: null,
        speakerVerified: false,
        installedTranslationIds: ['KJV', 'NIV']
      })
    ).toBeNull()
    expect(
      evaluateQuietLivePatternHint({
        activeSpeakerPersonId: 'person-pastor-1',
        speakerVerified: false,
        installedTranslationIds: ['KJV', 'NIV']
      })
    ).toBeNull()

    // Uninstalled translation produces NO hint.
    expect(
      evaluateQuietLivePatternHint({
        activeSpeakerPersonId: 'person-pastor-1',
        speakerVerified: true,
        installedTranslationIds: ['ASV']
      })
    ).toBeNull()

    // Verified speaker + installed translation produces quiet advisory-only hint.
    const hint = evaluateQuietLivePatternHint({
      activeSpeakerPersonId: 'person-pastor-1',
      speakerVerified: true,
      installedTranslationIds: ['KJV', 'NIV']
    })
    expect(hint).not.toBeNull()
    expect(hint?.advisoryOnly).toBe(true)
    expect(hint?.suggestedValue).toBe('KJV')

    // Operator override updates suggested value.
    expect(overrideLearnedPattern(rec.id, 'NIV')).toBe(true)
    const overriddenHint = evaluateQuietLivePatternHint({
      activeSpeakerPersonId: 'person-pastor-1',
      speakerVerified: true,
      installedTranslationIds: ['KJV', 'NIV']
    })
    expect(overriddenHint?.suggestedValue).toBe('NIV')

    // Immediate dismissal suppresses hints and persists across re-observation/restart.
    expect(dismissLearnedPattern(rec.id)).toBe(true)
    expect(
      evaluateQuietLivePatternHint({
        activeSpeakerPersonId: 'person-pastor-1',
        speakerVerified: true,
        installedTranslationIds: ['KJV', 'NIV']
      })
    ).toBeNull()

    recordLearnedPatternObservation({
      kind: 'speaker_translation',
      subjectKey: 'person-pastor-1',
      subjectLabel: 'Pastor Sam',
      valueKey: 'KJV',
      valueLabel: 'KJV',
      evidence: {
        serviceRunId: 'run-2',
        label: 'Dec 27 Service',
        observedAtMs: now + 7 * 86_400_000
      },
      nowMs: now + 7 * 86_400_000
    })
    expect(
      evaluateQuietLivePatternHint({
        activeSpeakerPersonId: 'person-pastor-1',
        speakerVerified: true,
        installedTranslationIds: ['KJV', 'NIV']
      })
    ).toBeNull()
  })

  test('privacy removal purges evidence for deleted service runs', () => {
    const now = Date.parse('2026-12-20T10:00:00Z')
    recordLearnedPatternObservation({
      kind: 'custom_term',
      subjectKey: 'term:elohim',
      subjectLabel: 'Elohim',
      valueKey: 'Elohim',
      valueLabel: 'Elohim',
      evidence: { serviceRunId: 'run-delete-me', label: 'Private Service', observedAtMs: now },
      nowMs: now
    })
    expect(listLearnedPatterns()).toHaveLength(1)

    const purged = purgeLearnedPatternEvidenceForRun('run-delete-me', now)
    expect(purged.removedPatterns).toBe(1)
    expect(listLearnedPatterns({ includeHistorical: true, includeDismissed: true })).toHaveLength(0)
  })

  test('partial-evidence purge retains surviving runs, unknown IDs return false, and dynamic decay recomputes at read time', () => {
    const t1 = Date.parse('2026-10-01T10:00:00Z')
    const t2 = Date.parse('2026-12-20T10:00:00Z')
    const later = Date.parse('2027-03-01T10:00:00Z')

    projectLearnedPatternsForRun(getSqlite(), 'run-1', {
      title: 'Oct Service',
      series: 'Advent',
      observedAtMs: t1,
      evidence: [
        { kind: 'speaker', key: 'person-1', label: 'Pastor Sam' },
        { kind: 'scripture', key: 'John 3:16', label: 'John 3:16' },
        { kind: 'theme', key: 'grace', label: 'Grace' },
        { kind: 'theme', key: 'hope', label: 'Hope' }
      ],
      nowMs: t1
    })
    projectLearnedPatternsForRun(getSqlite(), 'run-2', {
      title: 'Dec Service',
      series: 'Advent',
      observedAtMs: t2,
      evidence: [
        { kind: 'speaker', key: 'person-1', label: 'Pastor Sam' },
        { kind: 'scripture', key: 'John 3:16', label: 'John 3:16' }
      ],
      nowMs: t2
    })

    // Both sibling themes stay active (no multi-theme clobbering).
    const activeThemes = listLearnedPatterns({ nowMs: t2 }).filter(
      (p) => p.kind === 'theme_cooccurrence'
    )
    expect(activeThemes.map((p) => p.valueKey).sort()).toEqual(['grace', 'hope'])

    // Unknown IDs fail cleanly without throwing.
    expect(overrideLearnedPattern('missing-id', 'NIV')).toBe(false)
    expect(dismissLearnedPattern('missing-id')).toBe(false)

    // Dynamic recency bucket transitions to 'archive' when read months later.
    const aged = listLearnedPatterns({ nowMs: later })
    const opening = aged.find((p) => p.kind === 'opening_passage')
    expect(opening?.recurrenceCount).toBe(2)
    expect(opening?.recencyBucket).toBe('archive')

    // Purging run-1 keeps run-2 evidence on opening_passage while removing both Advent themes.
    const purged = purgeLearnedPatternEvidenceForRun('run-1', t2)
    expect(purged.removedPatterns).toBe(2)
    expect(purged.updatedPatterns).toBe(1)
    const remaining = listLearnedPatterns({ nowMs: t2 })
    expect(remaining).toHaveLength(1)
    expect(remaining[0]!.recurrenceCount).toBe(1)
  })
})
