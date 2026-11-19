import { emptyStabilizedSnapshot } from '../../../../../src/shared/transcriptStabilization'
import type {
  LiveScriptureFixtureBundle,
  LiveScriptureFixtureCase,
  ScriptedRetrievalResponse
} from '../types'

function snapshot(committed: string, previous = ''): ReturnType<typeof emptyStabilizedSnapshot> {
  const base = emptyStabilizedSnapshot()
  return {
    ...base,
    display: { committedText: committed, provisionalTail: '' },
    retrieval: { committedText: committed },
    revision:
      previous === committed
        ? null
        : {
            previousCommitted: previous,
            committedText: committed
          }
  }
}

function referenceHit(verseId: string): ScriptedRetrievalResponse {
  return {
    semanticOutcome: 'included',
    latencyMs: 10,
    candidates: [
      {
        canonicalVerseId: verseId,
        spanEndVerseId: verseId,
        score: 0.05,
        sources: ['reference'],
        chunkIds: [],
        sourceRanks: { reference: 1 }
      }
    ]
  }
}

function semanticHit(verseId: string, rank = 1): ScriptedRetrievalResponse {
  return {
    semanticOutcome: 'included',
    latencyMs: 18,
    candidates: [
      {
        canonicalVerseId: verseId,
        spanEndVerseId: verseId,
        score: 0.02,
        sources: ['semantic'],
        chunkIds: [],
        sourceRanks: { semantic: rank }
      }
    ]
  }
}

function caseOf(
  partial: Omit<LiveScriptureFixtureCase, 'entryMode' | 'split'> & {
    split?: LiveScriptureFixtureCase['split']
  }
): LiveScriptureFixtureCase {
  return {
    entryMode: 'snapshots',
    split: partial.split ?? 'development',
    ...partial
  }
}

/**
 * Licence-safe synthetic development corpus for VRS-317 (no field audio).
 */
export function buildSyntheticLiveScriptureCorpus(): LiveScriptureFixtureBundle {
  return {
    version: 1,
    provenance: {
      source: 'synthetic',
      description:
        'Synthetic hypothesis/snapshot fixtures for live scripture e2e regression. Not field calibration.',
      createdAt: '2026-09-02T00:00:00.000Z',
      licence: 'internal-synthetic'
    },
    cases: [
      caseOf({
        id: 'dev_explicit_john_3_16',
        description: 'Explicit spoken reference promotes John 3:16 without Live mutation',
        scenarioClass: 'explicit_ref',
        events: [
          { tMs: 0, kind: 'snapshot', snapshot: snapshot('') },
          { tMs: 1200, kind: 'snapshot', snapshot: snapshot('john three sixteen', '') },
          { tMs: 2000, kind: 'operator', type: 'accept', refId: 'JHN.3.16' }
        ],
        expected: {
          usefulWindows: [
            { startMs: 1000, endMs: 5000, acceptableCanonicalVerseIds: ['JHN.3.16'] }
          ],
          factualOutcome: { previewRefId: 'JHN.3.16', liveRefId: null }
        },
        retrievalByQuery: { 'john three sixteen': referenceHit('JHN.3.16') }
      }),
      caseOf({
        id: 'dev_paraphrase_loved_world',
        description: 'Paraphrase of John 3:16 promotes via semantic rank-1',
        scenarioClass: 'paraphrase',
        events: [{ tMs: 800, kind: 'snapshot', snapshot: snapshot('god so loved the world', '') }],
        expected: {
          usefulWindows: [{ startMs: 500, endMs: 4000, acceptableCanonicalVerseIds: ['JHN.3.16'] }],
          factualOutcome: { previewRefId: null, liveRefId: null }
        },
        retrievalByQuery: { 'god so loved the world': semanticHit('JHN.3.16', 1) }
      }),
      caseOf({
        id: 'dev_noisy_partial_ref',
        description: 'Noisy partial reference still recovers John 3:16',
        scenarioClass: 'noisy',
        events: [
          { tMs: 900, kind: 'snapshot', snapshot: snapshot('uh john three uh sixteen', '') }
        ],
        expected: {
          usefulWindows: [{ startMs: 500, endMs: 4000, acceptableCanonicalVerseIds: ['JHN.3.16'] }],
          factualOutcome: { previewRefId: null, liveRefId: null }
        },
        retrievalByQuery: { 'uh john three uh sixteen': referenceHit('JHN.3.16') }
      }),
      caseOf({
        id: 'dev_revised_correction',
        description: 'Revision from wrong book to John 3:16',
        scenarioClass: 'revised',
        events: [
          { tMs: 400, kind: 'snapshot', snapshot: snapshot('genesis one one', '') },
          {
            tMs: 1400,
            kind: 'snapshot',
            snapshot: snapshot('john three sixteen', 'genesis one one')
          }
        ],
        expected: {
          usefulWindows: [
            { startMs: 1200, endMs: 5000, acceptableCanonicalVerseIds: ['JHN.3.16'] }
          ],
          factualOutcome: { previewRefId: null, liveRefId: null }
        },
        retrievalByQuery: {
          'genesis one one': referenceHit('GEN.1.1'),
          'john three sixteen': referenceHit('JHN.3.16')
        }
      }),
      caseOf({
        id: 'dev_long_session_second_ref',
        description: 'Long session later mention remains useful',
        scenarioClass: 'long_session',
        events: [
          { tMs: 1000, kind: 'snapshot', snapshot: snapshot('psalm twenty three one', '') },
          {
            tMs: 45_000,
            kind: 'snapshot',
            snapshot: snapshot(
              'psalm twenty three one and later john three sixteen',
              'psalm twenty three one'
            )
          }
        ],
        expected: {
          usefulWindows: [
            { startMs: 40_000, endMs: 50_000, acceptableCanonicalVerseIds: ['JHN.3.16'] }
          ],
          factualOutcome: { previewRefId: null, liveRefId: null }
        },
        retrievalByQuery: {
          'psalm twenty three one': referenceHit('PSA.23.1'),
          'psalm twenty three one and later john three sixteen': referenceHit('JHN.3.16')
        }
      }),
      caseOf({
        id: 'dev_wrong_book_abstain',
        description: 'Wrong-book language abstains without a useful card',
        scenarioClass: 'wrong_book',
        events: [{ tMs: 700, kind: 'snapshot', snapshot: snapshot('the hobbit chapter one', '') }],
        expected: {
          usefulWindows: [],
          factualOutcome: { previewRefId: null, liveRefId: null }
        },
        retrievalByQuery: {
          'the hobbit chapter one': {
            semanticOutcome: 'included',
            latencyMs: 8,
            candidates: []
          }
        }
      }),
      caseOf({
        id: 'dev_semantic_unavailable_abstain',
        description: 'Semantic unavailable yields diagnosable abstention',
        scenarioClass: 'semantic_unavailable',
        events: [{ tMs: 500, kind: 'snapshot', snapshot: snapshot('god so loved the world', '') }],
        expected: {
          usefulWindows: [],
          factualOutcome: { previewRefId: null, liveRefId: null }
        },
        retrievalByQuery: {
          'god so loved the world': {
            semanticOutcome: 'unavailable',
            latencyMs: 1,
            candidates: []
          }
        }
      }),
      caseOf({
        id: 'dev_semantic_late_still_useful',
        description: 'Late semantic response still lands inside the useful window',
        scenarioClass: 'semantic_late',
        events: [{ tMs: 600, kind: 'snapshot', snapshot: snapshot('for god so loved', '') }],
        expected: {
          usefulWindows: [{ startMs: 500, endMs: 5000, acceptableCanonicalVerseIds: ['JHN.3.16'] }],
          factualOutcome: { previewRefId: null, liveRefId: null }
        },
        retrievalByQuery: {
          'for god so loved': { ...semanticHit('JHN.3.16', 1), latencyMs: 350 }
        }
      }),
      caseOf({
        id: 'dev_manual_override_dismiss',
        description: 'Operator dismisses without mutating Live',
        scenarioClass: 'manual_override',
        events: [
          { tMs: 500, kind: 'snapshot', snapshot: snapshot('john three sixteen', '') },
          { tMs: 1500, kind: 'operator', type: 'dismiss', refId: 'JHN.3.16' }
        ],
        expected: {
          usefulWindows: [{ startMs: 400, endMs: 3000, acceptableCanonicalVerseIds: ['JHN.3.16'] }],
          factualOutcome: { previewRefId: null, liveRefId: null }
        },
        retrievalByQuery: { 'john three sixteen': referenceHit('JHN.3.16') }
      })
    ]
  }
}
