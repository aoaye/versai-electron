import {
  SERVICE_UNDERSTANDING_FIXTURE_VERSION,
  type ServiceUnderstandingFixtureBundle,
  type ServiceUnderstandingFixtureCase
} from '../types'

const CREATED_AT = '2026-09-03T00:00:00.000Z'

function factualEvent(
  serviceUs: number,
  id: string,
  eventType: ServiceUnderstandingFixtureCase['factualEvents'][number]['eventType'],
  payload: ServiceUnderstandingFixtureCase['factualEvents'][number]['payload'],
  source: 'OPERATOR' | 'SYSTEM' | 'FALLBACK' = 'OPERATOR'
): ServiceUnderstandingFixtureCase['factualEvents'][number] {
  return {
    serviceUs,
    id,
    eventType,
    dataLevel: 'FACTUAL',
    source,
    payload
  }
}

/**
 * Licence-safe synthetic corpus covering every scenario class.
 * Slice B adds topic/fact/note labels on phase-coverage-sunday.
 * No real private transcript text.
 */
export function buildSyntheticCorpus(): ServiceUnderstandingFixtureBundle {
  const cases: ServiceUnderstandingFixtureCase[] = [
    {
      id: 'phase-coverage-sunday',
      description: 'Synthetic Sunday flow covering major named phases',
      scenarioClass: 'phase_coverage',
      planSnapshot: {
        planId: 'plan-sunday',
        items: [
          { id: 'item-pre', type: 'other', title: 'Pre-service countdown' },
          { id: 'item-worship', type: 'song', title: 'Opening worship song' },
          { id: 'item-prayer', type: 'other', title: 'Opening prayer' },
          { id: 'item-announce', type: 'other', title: 'Announcements' },
          { id: 'item-offering', type: 'other', title: 'Offering' },
          { id: 'item-sermon', type: 'scripture', title: 'Sermon message' },
          { id: 'item-communion', type: 'other', title: 'Communion' },
          { id: 'item-ministry', type: 'other', title: 'Ministry response' }
        ]
      },
      factualEvents: [
        factualEvent(0, 'ev-start', 'SERVICE_STARTED', {
          payloadVersion: 1,
          startSource: 'EXPLICIT',
          title: 'Sunday service',
          planId: 'plan-sunday'
        }),
        factualEvent(60_000_000, 'ev-worship', 'AGENDA_ITEM_DISPLAYED', {
          payloadVersion: 1,
          itemId: 'item-worship',
          itemType: 'song',
          title: 'Opening worship song'
        }),
        factualEvent(60_000_000, 'ev-song-start', 'SONG_STARTED', {
          payloadVersion: 1,
          itemId: 'item-worship',
          title: 'Opening worship song'
        }),
        factualEvent(300_000_000, 'ev-prayer', 'AGENDA_ITEM_DISPLAYED', {
          payloadVersion: 1,
          itemId: 'item-prayer',
          itemType: 'other',
          title: 'Opening prayer'
        }),
        factualEvent(420_000_000, 'ev-announce', 'AGENDA_ITEM_DISPLAYED', {
          payloadVersion: 1,
          itemId: 'item-announce',
          itemType: 'other',
          title: 'Announcements'
        }),
        factualEvent(540_000_000, 'ev-offering', 'AGENDA_ITEM_DISPLAYED', {
          payloadVersion: 1,
          itemId: 'item-offering',
          itemType: 'other',
          title: 'Offering'
        }),
        factualEvent(660_000_000, 'ev-sermon', 'AGENDA_ITEM_DISPLAYED', {
          payloadVersion: 1,
          itemId: 'item-sermon',
          itemType: 'scripture',
          title: 'Sermon message'
        }),
        factualEvent(1_200_000_000, 'ev-communion', 'AGENDA_ITEM_DISPLAYED', {
          payloadVersion: 1,
          itemId: 'item-communion',
          itemType: 'other',
          title: 'Communion'
        }),
        factualEvent(1_400_000_000, 'ev-ministry', 'AGENDA_ITEM_DISPLAYED', {
          payloadVersion: 1,
          itemId: 'item-ministry',
          itemType: 'other',
          title: 'Ministry response'
        }),
        factualEvent(1_600_000_000, 'ev-end', 'SERVICE_ENDED', {
          payloadVersion: 1,
          reason: 'EXPLICIT'
        })
      ],
      transcriptSegments: [
        {
          id: 'seg-worship',
          startServiceUs: 90_000_000,
          endServiceUs: 120_000_000,
          text: 'we praise your name in worship',
          confidence: 0.9,
          language: 'en'
        },
        {
          id: 'seg-sermon-grace-1',
          startServiceUs: 700_000_000,
          endServiceUs: 760_000_000,
          text: 'today the sermon message is about grace grace and the gracious gift of mercy',
          confidence: 0.85,
          language: 'en'
        },
        {
          id: 'seg-sermon-grace-2',
          startServiceUs: 780_000_000,
          endServiceUs: 840_000_000,
          text: 'grace transforms us because grace is sufficient and grace abounds',
          confidence: 0.88,
          language: 'en'
        },
        {
          id: 'seg-sermon-faith',
          startServiceUs: 900_000_000,
          endServiceUs: 980_000_000,
          text: 'later we turn to faith faith and believe with faithful trust',
          confidence: 0.86,
          language: 'en'
        },
        {
          id: 'seg-sermon-grace-revisit',
          startServiceUs: 1_050_000_000,
          endServiceUs: 1_120_000_000,
          text: 'returning again to grace we remember grace and mercy once more',
          confidence: 0.84,
          language: 'en'
        },
        {
          id: 'seg-incidental',
          startServiceUs: 1_150_000_000,
          endServiceUs: 1_160_000_000,
          text: 'amen',
          confidence: 0.7,
          language: 'en'
        }
      ],
      groundTruthPhases: [
        { startServiceUs: 0, endServiceUs: 60_000_000, phase: 'PRE_SERVICE' },
        { startServiceUs: 60_000_000, endServiceUs: 300_000_000, phase: 'WORSHIP' },
        { startServiceUs: 300_000_000, endServiceUs: 420_000_000, phase: 'PRAYER' },
        { startServiceUs: 420_000_000, endServiceUs: 540_000_000, phase: 'ANNOUNCEMENTS' },
        { startServiceUs: 540_000_000, endServiceUs: 660_000_000, phase: 'OFFERING' },
        { startServiceUs: 660_000_000, endServiceUs: 1_200_000_000, phase: 'SERMON' },
        { startServiceUs: 1_200_000_000, endServiceUs: 1_400_000_000, phase: 'COMMUNION' },
        { startServiceUs: 1_400_000_000, endServiceUs: 1_600_000_000, phase: 'MINISTRY' }
      ],
      groundTruthTopics: [
        {
          startServiceUs: 700_000_000,
          endServiceUs: 840_000_000,
          topicId: 'sermon:grace',
          label: 'Grace'
        },
        {
          startServiceUs: 900_000_000,
          endServiceUs: 980_000_000,
          topicId: 'sermon:faith',
          label: 'Faith'
        },
        {
          startServiceUs: 1_050_000_000,
          endServiceUs: 1_120_000_000,
          topicId: 'sermon:grace',
          label: 'Grace revisited'
        }
      ],
      groundTruthFacts: [
        {
          id: 'fact-grace',
          startServiceUs: 700_000_000,
          endServiceUs: 760_000_000,
          claimText: 'sermon is about grace',
          evidenceSegmentIds: ['seg-sermon-grace-1']
        },
        {
          id: 'fact-worship-praise',
          startServiceUs: 90_000_000,
          endServiceUs: 120_000_000,
          claimText: 'congregation praised during worship',
          evidenceSegmentIds: ['seg-worship']
        }
      ],
      groundTruthNotes: [
        {
          noteId: 'note-grace',
          claimText: 'sermon is about grace',
          citedEvidenceIds: ['seg-sermon-grace-1'],
          unsupported: false
        },
        {
          noteId: 'note-unsupported',
          claimText: 'unrelated claim without service evidence',
          citedEvidenceIds: ['seg-missing'],
          unsupported: true
        }
      ]
    },
    {
      id: 'short-transition-worship-prayer',
      description: 'Very short dwell between worship and prayer',
      scenarioClass: 'short_transition',
      planSnapshot: {
        planId: 'plan-short',
        items: [
          { id: 'item-w', type: 'song', title: 'Worship song' },
          { id: 'item-p', type: 'other', title: 'Prayer' }
        ]
      },
      factualEvents: [
        factualEvent(0, 'st-w', 'AGENDA_ITEM_DISPLAYED', {
          payloadVersion: 1,
          itemId: 'item-w',
          itemType: 'song',
          title: 'Worship song'
        }),
        factualEvent(5_000_000, 'st-p', 'AGENDA_ITEM_DISPLAYED', {
          payloadVersion: 1,
          itemId: 'item-p',
          itemType: 'other',
          title: 'Prayer'
        })
      ],
      transcriptSegments: [],
      groundTruthPhases: [
        { startServiceUs: 0, endServiceUs: 5_000_000, phase: 'WORSHIP' },
        { startServiceUs: 5_000_000, endServiceUs: 20_000_000, phase: 'PRAYER' }
      ]
    },
    {
      id: 'uncertain-weak-evidence',
      description: 'Ambiguous transcript with no clear phase cue',
      scenarioClass: 'uncertain',
      planSnapshot: null,
      factualEvents: [
        factualEvent(0, 'unc-start', 'SERVICE_STARTED', {
          payloadVersion: 1,
          startSource: 'FIRST_LIVE',
          title: 'Ad-hoc',
          planId: null
        })
      ],
      transcriptSegments: [
        {
          id: 'seg-ambig',
          startServiceUs: 10_000_000,
          text: 'and then we continue with the next thing',
          confidence: 0.4,
          language: 'en'
        }
      ],
      groundTruthPhases: [
        { startServiceUs: 0, endServiceUs: 10_000_000, phase: 'PRE_SERVICE' },
        { startServiceUs: 10_000_000, endServiceUs: 60_000_000, phase: 'UNCERTAIN' }
      ]
    },
    {
      id: 'corrections-supersession',
      description: 'Transcript correction supersedes a wrong initial segment',
      scenarioClass: 'corrections',
      planSnapshot: {
        planId: 'plan-corr',
        items: [{ id: 'item-sermon', type: 'scripture', title: 'Sermon' }]
      },
      factualEvents: [
        factualEvent(0, 'corr-agenda', 'AGENDA_ITEM_DISPLAYED', {
          payloadVersion: 1,
          itemId: 'item-sermon',
          itemType: 'scripture',
          title: 'Sermon'
        })
      ],
      transcriptSegments: [
        {
          id: 'seg-wrong',
          startServiceUs: 20_000_000,
          text: 'please stand for the offering now',
          confidence: 0.5,
          language: 'en'
        }
      ],
      corrections: [
        {
          id: 'seg-fixed',
          startServiceUs: 25_000_000,
          text: 'today the sermon message continues',
          confidence: 0.9,
          language: 'en',
          supersedesSegmentId: 'seg-wrong'
        }
      ],
      groundTruthPhases: [{ startServiceUs: 0, endServiceUs: 100_000_000, phase: 'SERMON' }]
    },
    {
      id: 'gaps-null-end',
      description: 'Transcript gap with null endServiceUs — no fabricated continuity',
      scenarioClass: 'gaps',
      planSnapshot: {
        planId: 'plan-gaps',
        items: [
          { id: 'item-w', type: 'song', title: 'Worship' },
          { id: 'item-s', type: 'scripture', title: 'Sermon message' }
        ]
      },
      factualEvents: [
        factualEvent(0, 'gap-w', 'SONG_STARTED', {
          payloadVersion: 1,
          itemId: 'item-w',
          title: 'Worship'
        }),
        factualEvent(200_000_000, 'gap-s', 'AGENDA_ITEM_DISPLAYED', {
          payloadVersion: 1,
          itemId: 'item-s',
          itemType: 'scripture',
          title: 'Sermon message'
        })
      ],
      transcriptSegments: [
        {
          id: 'seg-open-end',
          startServiceUs: 10_000_000,
          endServiceUs: null,
          text: 'singing in worship together',
          confidence: 0.8,
          language: 'en'
        }
      ],
      groundTruthPhases: [
        { startServiceUs: 0, endServiceUs: 100_000_000, phase: 'WORSHIP' },
        // Unlabelled gap 100M–200M excluded from ground truth
        { startServiceUs: 200_000_000, endServiceUs: 400_000_000, phase: 'SERMON' }
      ]
    },
    {
      id: 'ad-hoc-no-plan',
      description: 'Ad-hoc service with null planId and empty plan cues',
      scenarioClass: 'ad_hoc',
      planSnapshot: { planId: null, items: [] },
      factualEvents: [
        factualEvent(0, 'adhoc-start', 'SERVICE_STARTED', {
          payloadVersion: 1,
          startSource: 'RECORDING',
          title: 'Spontaneous gathering',
          planId: null
        }),
        factualEvent(50_000_000, 'adhoc-song', 'SONG_STARTED', {
          payloadVersion: 1,
          itemId: 'improvised-song',
          title: 'Spontaneous worship song'
        })
      ],
      transcriptSegments: [
        {
          id: 'seg-adhoc-pray',
          startServiceUs: 120_000_000,
          text: 'let us pray together now',
          confidence: 0.7,
          language: 'en'
        }
      ],
      groundTruthPhases: [
        { startServiceUs: 0, endServiceUs: 50_000_000, phase: 'PRE_SERVICE' },
        { startServiceUs: 50_000_000, endServiceUs: 120_000_000, phase: 'WORSHIP' },
        { startServiceUs: 120_000_000, endServiceUs: 200_000_000, phase: 'PRAYER' }
      ]
    },
    {
      id: 'plan-deviation-skip-reorder',
      description: 'Operator skips planned prayer and jumps to sermon',
      scenarioClass: 'plan_deviation',
      planSnapshot: {
        planId: 'plan-dev',
        items: [
          { id: 'item-w', type: 'song', title: 'Worship song' },
          { id: 'item-p', type: 'other', title: 'Prayer' },
          { id: 'item-s', type: 'scripture', title: 'Sermon message' }
        ]
      },
      factualEvents: [
        factualEvent(0, 'dev-w', 'AGENDA_ITEM_DISPLAYED', {
          payloadVersion: 1,
          itemId: 'item-w',
          itemType: 'song',
          title: 'Worship song'
        }),
        factualEvent(100_000_000, 'dev-s', 'AGENDA_ITEM_DISPLAYED', {
          payloadVersion: 1,
          itemId: 'item-s',
          itemType: 'scripture',
          title: 'Sermon message'
        })
      ],
      transcriptSegments: [],
      operatorPhaseAnchors: [
        {
          id: 'anchor-sermon',
          serviceUs: 100_000_000,
          phase: 'SERMON'
        }
      ],
      groundTruthPhases: [
        { startServiceUs: 0, endServiceUs: 100_000_000, phase: 'WORSHIP' },
        { startServiceUs: 100_000_000, endServiceUs: 500_000_000, phase: 'SERMON' }
      ]
    },
    {
      id: 'interleave-worship-sermon-cues',
      description: 'Interleaved song and scripture cues during a mixed segment',
      scenarioClass: 'interleave',
      planSnapshot: {
        planId: 'plan-inter',
        items: [
          { id: 'item-w', type: 'song', title: 'Worship song' },
          { id: 'item-s', type: 'scripture', title: 'Sermon scripture' }
        ]
      },
      factualEvents: [
        factualEvent(0, 'int-song', 'SONG_STARTED', {
          payloadVersion: 1,
          itemId: 'item-w',
          title: 'Worship song'
        }),
        factualEvent(30_000_000, 'int-slide', 'SLIDE_DISPLAYED', {
          payloadVersion: 1,
          slideId: 'slide-scripture',
          itemId: 'item-s',
          textPreview: 'sermon scripture reading'
        }),
        factualEvent(40_000_000, 'int-song2', 'SONG_STARTED', {
          payloadVersion: 1,
          itemId: 'item-w',
          title: 'Worship song'
        })
      ],
      transcriptSegments: [
        {
          id: 'seg-inter-w',
          startServiceUs: 10_000_000,
          text: 'lifting praise in worship',
          confidence: 0.8,
          language: 'en'
        },
        {
          id: 'seg-inter-s',
          startServiceUs: 35_000_000,
          text: 'the sermon teaching continues',
          confidence: 0.75,
          language: 'en'
        }
      ],
      groundTruthPhases: [
        { startServiceUs: 0, endServiceUs: 30_000_000, phase: 'WORSHIP' },
        { startServiceUs: 30_000_000, endServiceUs: 40_000_000, phase: 'SERMON' },
        { startServiceUs: 40_000_000, endServiceUs: 80_000_000, phase: 'WORSHIP' }
      ]
    }
  ]

  return {
    version: SERVICE_UNDERSTANDING_FIXTURE_VERSION,
    provenance: {
      source: 'synthetic',
      description:
        'Licence-safe synthetic service-understanding corpus for CI regression (VRS-219)',
      createdAt: CREATED_AT,
      language: 'en',
      retentionExportPolicy: 'ci-synthetic-no-export-restriction',
      licence: 'CC0-1.0'
    },
    cases
  }
}
