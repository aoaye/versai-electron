import { detectTopicOccurrences } from '../../../../src/shared/serviceUnderstanding/topic/detector'
import { TOPIC_UNCLASSIFIED } from '../../../../src/shared/serviceUnderstanding/topic/types'

describe('topic detector (VRS-223)', () => {
  const sermonPhase = [
    {
      id: 'phase-sermon',
      kind: 'PHASE',
      phase: 'SERMON',
      startServiceUs: 0,
      endServiceUs: 600_000_000
    }
  ]

  it('detects multiple distinct taxonomy topics with evidence', () => {
    const occurrences = detectTopicOccurrences({
      phaseSegments: sermonPhase,
      transcriptSegments: [
        {
          id: 'seg-grace',
          text: 'grace grace and gracious mercy fills this teaching on grace',
          startServiceUs: 0,
          endServiceUs: 50_000_000
        },
        {
          id: 'seg-faith',
          text: 'faith faith and faithful believe trust in faith today',
          startServiceUs: 120_000_000,
          endServiceUs: 180_000_000
        }
      ],
      policy: {
        windowSizeServiceUs: 60_000_000,
        minOccurrenceDurationUs: 10_000_000,
        mergeSameTaxonomyGapUs: 30_000_000,
        taxonomyHitThreshold: 0.05
      }
    })

    const taxonomies = occurrences.map((o) => o.taxonomyId)
    expect(taxonomies).toContain('sermon:grace')
    expect(taxonomies).toContain('sermon:faith')
    for (const occurrence of occurrences) {
      expect(occurrence.endServiceUs).toBeGreaterThan(occurrence.startServiceUs)
      expect(occurrence.evidence.evidenceSegmentIds.length).toBeGreaterThan(0)
    }
  })

  it('forms separate occurrences for revisited taxonomy with related ids', () => {
    const occurrences = detectTopicOccurrences({
      phaseSegments: sermonPhase,
      transcriptSegments: [
        {
          id: 'seg-grace-1',
          text: 'grace grace gracious mercy and grace again',
          startServiceUs: 0,
          endServiceUs: 40_000_000
        },
        {
          id: 'seg-grace-2',
          text: 'returning to grace grace and mercy once more',
          startServiceUs: 200_000_000,
          endServiceUs: 250_000_000
        }
      ],
      policy: {
        windowSizeServiceUs: 60_000_000,
        minOccurrenceDurationUs: 10_000_000,
        mergeSameTaxonomyGapUs: 30_000_000,
        taxonomyHitThreshold: 0.05
      }
    })

    const grace = occurrences.filter((o) => o.taxonomyId === 'sermon:grace')
    expect(grace.length).toBeGreaterThanOrEqual(2)
    expect(grace[0]!.relatedOccurrenceIds).toContain(grace[1]!.id)
    expect(grace[1]!.relatedOccurrenceIds).toContain(grace[0]!.id)
  })

  it('abstains on incidental short mentions and uses UNCLASSIFIED for ambiguous long text', () => {
    const incidental = detectTopicOccurrences({
      phaseSegments: sermonPhase,
      transcriptSegments: [
        {
          id: 'seg-hi',
          text: 'grace',
          startServiceUs: 0,
          endServiceUs: 1_000_000
        }
      ],
      policy: {
        windowSizeServiceUs: 60_000_000,
        minOccurrenceDurationUs: 10_000_000,
        taxonomyHitThreshold: 0.05
      }
    })
    expect(incidental).toHaveLength(0)

    const ambiguous = detectTopicOccurrences({
      phaseSegments: sermonPhase,
      transcriptSegments: [
        {
          id: 'seg-long',
          text: 'today we gather and speak many ordinary words without a clear theme signal here at all',
          startServiceUs: 0,
          endServiceUs: 50_000_000
        }
      ],
      policy: {
        windowSizeServiceUs: 60_000_000,
        minOccurrenceDurationUs: 10_000_000,
        minTextLengthForUnclassified: 40,
        taxonomyHitThreshold: 0.08
      }
    })
    expect(ambiguous.length).toBeGreaterThanOrEqual(1)
    expect(ambiguous.every((o) => o.taxonomyId === TOPIC_UNCLASSIFIED)).toBe(true)
  })

  it('attaches scripture occurrence ids when present in window', () => {
    const occurrences = detectTopicOccurrences({
      phaseSegments: sermonPhase,
      transcriptSegments: [
        {
          id: 'seg-grace',
          text: 'grace grace and the gracious gospel of grace',
          startServiceUs: 10_000_000,
          endServiceUs: 50_000_000
        }
      ],
      scriptureOccurrences: [
        {
          id: 'scripture-john',
          resourceId: 'john-3-16',
          title: 'John 3:16',
          startServiceUs: 15_000_000,
          endServiceUs: 20_000_000
        }
      ],
      policy: {
        windowSizeServiceUs: 60_000_000,
        minOccurrenceDurationUs: 10_000_000,
        taxonomyHitThreshold: 0.05
      }
    })

    expect(occurrences.length).toBeGreaterThanOrEqual(1)
    expect(occurrences[0]!.evidence.scriptureOccurrenceIds).toContain('scripture-john')
    expect(occurrences[0]!.evidence.evidenceSegmentIds).toContain('seg-grace')
  })

  it('does not invent confident free-form labels outside taxonomy', () => {
    const occurrences = detectTopicOccurrences({
      phaseSegments: sermonPhase,
      transcriptSegments: [
        {
          id: 'seg-weird',
          text: 'quantum eschatology hypercalvinism neoorthodoxy invented label soup',
          startServiceUs: 0,
          endServiceUs: 50_000_000
        }
      ],
      policy: {
        windowSizeServiceUs: 60_000_000,
        minOccurrenceDurationUs: 10_000_000,
        minTextLengthForUnclassified: 40
      }
    })

    for (const occurrence of occurrences) {
      expect(
        occurrence.taxonomyId === TOPIC_UNCLASSIFIED || occurrence.taxonomyId.startsWith('sermon:')
      ).toBe(true)
      expect(occurrence.taxonomyId).not.toMatch(/quantum|hypercalvinism|invented/i)
    }
  })

  it('ignores non spoken-teaching phases', () => {
    const occurrences = detectTopicOccurrences({
      phaseSegments: [
        {
          id: 'phase-worship',
          kind: 'PHASE',
          phase: 'WORSHIP',
          startServiceUs: 0,
          endServiceUs: 200_000_000
        }
      ],
      transcriptSegments: [
        {
          id: 'seg-grace',
          text: 'grace grace grace grace',
          startServiceUs: 10_000_000,
          endServiceUs: 50_000_000
        }
      ]
    })
    expect(occurrences).toHaveLength(0)
  })
})
