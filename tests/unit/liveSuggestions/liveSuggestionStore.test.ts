import { act } from 'react'
import {
  emptyStabilizedSnapshot,
  type StabilizedTranscriptSnapshot
} from '../../../src/shared/transcriptStabilization'

const mockRetrievalSearch = jest.fn()
const mockHydrateCanonicalRefs = jest.fn()
const mockGetVersesByRange = jest.fn()

function snapshotWithCommitted(committed: string, revision = true): StabilizedTranscriptSnapshot {
  const base = emptyStabilizedSnapshot()
  return {
    ...base,
    display: { committedText: committed, provisionalTail: '' },
    retrieval: { committedText: committed },
    revision: revision ? { previousCommitted: '', committedText: committed } : null
  }
}

function searchResult(
  verseId: string,
  score: number
): {
  success: true
  data: {
    candidates: Array<{
      canonicalVerseId: string
      spanEndVerseId: string
      score: number
      sources: string[]
      chunkIds: string[]
    }>
    partial: { semantic: false; semanticOutcome: 'included' }
  }
} {
  return {
    success: true,
    data: {
      candidates: [
        {
          canonicalVerseId: verseId,
          spanEndVerseId: verseId,
          score,
          sources: ['semantic'],
          chunkIds: []
        }
      ],
      partial: { semantic: false, semanticOutcome: 'included' }
    }
  }
}

function hydratedRef(
  verseId: string,
  text: string
): {
  canonicalVerseId: string
  spanEndVerseId: string
  bookNumber: number
  bookName: string
  chapter: number
  verseStart: number
  verseEnd: number
  endChapter: null
  text: string
  score: number
  sources: string[]
} {
  return {
    canonicalVerseId: verseId,
    spanEndVerseId: verseId,
    bookNumber: 43,
    bookName: 'John',
    chapter: 3,
    verseStart: 16,
    verseEnd: 16,
    endChapter: null,
    text,
    score: 0.9,
    sources: ['semantic']
  }
}

Object.assign(globalThis, {
  window: {
    api: {
      retrieval: { search: mockRetrievalSearch },
      bible: {
        hydrateCanonicalRefs: mockHydrateCanonicalRefs,
        getVersesByRange: mockGetVersesByRange,
        onInstallProgress: jest.fn()
      }
    }
  }
})

import { useBibleStore } from '../../../src/renderer/src/stores/bibleStore'
import { usePresentationStore } from '../../../src/renderer/src/stores/presentationStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import { useLiveSuggestionStore } from '../../../src/renderer/src/stores/liveSuggestionStore'

describe('liveSuggestionStore', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    act(() => {
      useLiveSuggestionStore.getState().setEnabled(false)
      useBibleStore.setState({
        installedBibles: [
          {
            id: 'KJV',
            name: 'King James Version',
            language: 'en',
            createdAt: new Date(),
            updatedAt: new Date()
          }
        ]
      })
      useSettingsStore.setState({
        scriptureVerseLayout: 'per-verse',
        translationLabelFormat: 'id',
        primaryTranslationId: 'KJV'
      })
      usePresentationStore.setState({
        liveSlideId: 'live-1',
        transientPreviewSlides: []
      })
    })
  })

  it('invokes retrieval with live surface profile', async () => {
    mockRetrievalSearch.mockResolvedValue(searchResult('JHN.3.16', 0.08))
    mockHydrateCanonicalRefs.mockResolvedValue({
      success: true,
      data: [hydratedRef('JHN.3.16', 'For God so loved the world')]
    })

    act(() => {
      useLiveSuggestionStore.getState().setEnabled(true)
      useLiveSuggestionStore
        .getState()
        .ingestSnapshot(snapshotWithCommitted('for God so loved the world today'))
    })

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30))
    })

    expect(mockRetrievalSearch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        surface: 'live',
        translationIds: ['KJV'],
        searchTranslationIds: ['KJV'],
        displayTranslationId: 'KJV'
      })
    )
    expect(useLiveSuggestionStore.getState().cards).toHaveLength(1)
  })

  it('drops stale retrieval results when a newer trigger supersedes', async () => {
    let resolveFirst!: (value: unknown) => void
    let resolveSecond!: (value: unknown) => void
    const firstPending = new Promise((resolve) => {
      resolveFirst = resolve
    })
    const secondPending = new Promise((resolve) => {
      resolveSecond = resolve
    })

    mockRetrievalSearch.mockReturnValueOnce(firstPending).mockReturnValueOnce(secondPending)
    mockHydrateCanonicalRefs.mockImplementation(async (_translationId, candidates) => ({
      success: true,
      data: candidates.map((candidate) =>
        hydratedRef(
          candidate.canonicalVerseId,
          candidate.canonicalVerseId === 'JHN.3.14' ? 'fresh verse' : 'stale verse'
        )
      )
    }))

    const store = useLiveSuggestionStore.getState()
    act(() => {
      store.setEnabled(true)
      store.ingestSnapshot(snapshotWithCommitted('first live query phrase long enough'))
    })

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 900))
      useLiveSuggestionStore
        .getState()
        .ingestSnapshot(
          snapshotWithCommitted('first live query phrase long enough extended further now')
        )
    })

    expect(mockRetrievalSearch).toHaveBeenCalledTimes(2)

    resolveSecond(searchResult('JHN.3.14', 0.09))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30))
    })

    expect(useLiveSuggestionStore.getState().cards.map((card) => card.canonicalVerseId)).toEqual([
      'JHN.3.14'
    ])

    resolveFirst(searchResult('JHN.3.15', 0.2))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30))
    })

    const ids = useLiveSuggestionStore.getState().cards.map((card) => card.canonicalVerseId)
    expect(ids).toEqual(['JHN.3.14'])
  })

  it('moves an unsupported prior suggestion to Recent after a successful abstention', async () => {
    const store = useLiveSuggestionStore.getState()
    const reference = searchResult('JHN.3.16', 0.08)
    mockRetrievalSearch.mockResolvedValueOnce(reference).mockResolvedValueOnce({
      ...reference,
      data: { ...reference.data, candidates: [] }
    })
    mockHydrateCanonicalRefs
      .mockResolvedValueOnce({ success: true, data: [hydratedRef('JHN.3.16', 'For God so loved')] })
      .mockResolvedValueOnce({ success: true, data: [] })
    store.setEnabled(true)
    store.ingestSnapshot(snapshotWithCommitted('John chapter three verse sixteen'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    store.ingestSnapshot(
      snapshotWithCommitted('For the sound check we will count verse one and verse two and stop')
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(useLiveSuggestionStore.getState().cards).toEqual([])
    expect(
      useLiveSuggestionStore.getState().recentCards.map((card) => card.canonicalVerseId)
    ).toEqual(['JHN.3.16'])
  })

  it('acceptCard updates preview without changing liveSlideId', async () => {
    mockGetVersesByRange.mockResolvedValue({
      success: true,
      data: [
        {
          bookNumber: 43,
          chapter: 3,
          verse: 16,
          text: 'For God so loved the world'
        }
      ]
    })

    const card = {
      canonicalVerseId: 'JHN.3.16',
      spanEndVerseId: 'JHN.3.16',
      referenceLabel: 'John 3:16',
      snippet: 'For God so loved',
      score: 0.08,
      visible: true,
      promotedAtMs: Date.now(),
      dwellRemainingMs: 0,
      hydrated: hydratedRef('JHN.3.16', 'For God so loved the world')
    }

    const onPreview = jest.fn()
    let accepted = false
    await act(async () => {
      accepted = await useLiveSuggestionStore.getState().acceptCard(card, onPreview)
    })

    expect(accepted).toBe(true)
    expect(onPreview).toHaveBeenCalled()
    expect(usePresentationStore.getState().liveSlideId).toBe('live-1')
  })
})

describe('reference partial and final reuse', () => {
  it.each([
    ['reference_resolved', 1],
    ['timed_out', 2],
    ['failed', 2]
  ] as const)('performs the appropriate number of requests after %s', async (outcome, requests) => {
    jest.clearAllMocks()
    const sample = searchResult('JHN.3.16', 0.08)
    mockRetrievalSearch.mockResolvedValue({
      ...sample,
      data: {
        ...sample.data,
        partial: { semantic: outcome !== 'reference_resolved', semanticOutcome: outcome }
      }
    })
    mockHydrateCanonicalRefs.mockResolvedValue({
      success: true,
      data: [hydratedRef('JHN.3.16', 'Test')]
    })
    const store = useLiveSuggestionStore.getState()
    store.setEnabled(false)
    store.setEnabled(true)
    const raw = 'John 3:16'
    const snapshot = { ...snapshotWithCommitted(''), policyId: 'streaming-direct' as const }
    store.ingestSnapshot({ ...snapshot, display: { committedText: '', provisionalTail: raw } })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
    store.ingestSnapshot({
      ...snapshot,
      display: { committedText: raw, provisionalTail: '' },
      retrieval: { committedText: raw },
      revision: { previousCommitted: '', committedText: raw }
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
    expect(mockRetrievalSearch).toHaveBeenCalledTimes(requests)
    store.reset()
  })
})

it.each([
  [200, true],
  [1100, false]
] as const)(
  'uses measured gap %i ms to bound recent passage context',
  async (gap, expectContext) => {
    jest.clearAllMocks()
    mockRetrievalSearch.mockResolvedValue(searchResult('LUK.1.26', 0.1))
    mockHydrateCanonicalRefs.mockResolvedValue({
      success: true,
      data: [hydratedRef('LUK.1.26', 'Gabriel')]
    })
    const store = useLiveSuggestionStore.getState()
    store.setEnabled(false)
    store.setEnabled(true)
    const anchor = 'The angel spoke to Mary about the child'
    const first = {
      ...snapshotWithCommitted(anchor),
      policyId: 'streaming-direct' as const,
      revision: { previousCommitted: '', committedText: anchor }
    }
    store.ingestSnapshot(first)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
    // Advance the assembler clock only after the first search has fully settled.
    const baseline = Date.now()
    const now = jest.spyOn(Date, 'now').mockReturnValue(baseline + 1200)
    try {
      const next = anchor + ' Fear not'
      store.ingestSnapshot({
        ...first,
        display: { committedText: next, provisionalTail: '' },
        retrieval: { committedText: next, precedingSpeechGapMs: gap },
        revision: { previousCommitted: anchor, committedText: next }
      })
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10))
      })
      expect(mockRetrievalSearch).toHaveBeenCalledTimes(2)
      expect(mockRetrievalSearch.mock.calls[1][1].nearbyVerse).toBe(
        expectContext ? 'LUK.1.26' : undefined
      )
    } finally {
      now.mockRestore()
      store.reset()
    }
  }
)
