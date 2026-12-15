import { act } from 'react'
import {
  emptyStabilizedSnapshot,
  type StabilizedTranscriptSnapshot
} from '../../../src/shared/transcriptStabilization'

const mockRetrievalSearch = jest.fn()
const mockGetModelStatus = jest.fn()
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
      retrieval: { search: mockRetrievalSearch, getModelStatus: mockGetModelStatus },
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
    jest.resetAllMocks()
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

  it('retains a held suggestion across abstentions for the 10s hold window and retires it to Recent on expiry', async () => {
    jest.useFakeTimers()
    const store = useLiveSuggestionStore.getState()
    const reference = searchResult('JHN.3.16', 0.08)
    mockRetrievalSearch.mockResolvedValueOnce(reference).mockResolvedValueOnce({
      ...reference,
      data: { ...reference.data, candidates: [] }
    })
    mockHydrateCanonicalRefs
      .mockResolvedValueOnce({ success: true, data: [hydratedRef('JHN.3.16', 'For God so loved')] })
      .mockResolvedValueOnce({ success: true, data: [] })
    try {
      store.setEnabled(true)
      store.ingestSnapshot(snapshotWithCommitted('John chapter three verse sixteen'))
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0)
      })
      store.ingestSnapshot(
        snapshotWithCommitted('For the sound check we will count verse one and verse two and stop')
      )
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0)
      })

      const heldState = useLiveSuggestionStore.getState()
      expect(heldState.cards.map((card) => card.canonicalVerseId)).toEqual(['JHN.3.16'])
      expect(heldState.cards[0]?.heldUntilMs).toBeGreaterThan(Date.now())
      expect(heldState.recentCards).toEqual([])

      await act(async () => {
        await jest.advanceTimersByTimeAsync(10_000)
      })
      expect(useLiveSuggestionStore.getState().cards).toEqual([])
      expect(
        useLiveSuggestionStore.getState().recentCards.map((card) => card.canonicalVerseId)
      ).toEqual(['JHN.3.16'])
    } finally {
      jest.useRealTimers()
    }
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

describe('VRS-354 hold window, freeze, dismiss cooldown, and semantic status', () => {
  beforeEach(() => {
    jest.resetAllMocks()
    act(() => {
      useLiveSuggestionStore.getState().setEnabled(false)
      useLiveSuggestionStore.getState().reset()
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

  it('replaces a held card immediately when a new scripture match arrives', async () => {
    jest.useFakeTimers()
    const store = useLiveSuggestionStore.getState()
    const first = searchResult('JHN.3.16', 0.08)
    const abstention = { ...first, data: { ...first.data, candidates: [] } }
    const second = {
      ...first,
      data: {
        ...first.data,
        candidates: [
          {
            canonicalVerseId: 'ROM.8.28',
            spanEndVerseId: 'ROM.8.28',
            score: 0.09,
            sources: ['reference'],
            chunkIds: []
          }
        ]
      }
    }
    mockRetrievalSearch
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(abstention)
      .mockResolvedValueOnce(second)
    mockHydrateCanonicalRefs
      .mockResolvedValueOnce({ success: true, data: [hydratedRef('JHN.3.16', 'For God so loved')] })
      .mockResolvedValueOnce({ success: true, data: [] })
      .mockResolvedValueOnce({
        success: true,
        data: [hydratedRef('ROM.8.28', 'We know that all things work together')]
      })

    try {
      store.setEnabled(true)
      store.ingestSnapshot(snapshotWithCommitted('John chapter three verse sixteen'))
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0)
      })
      await act(async () => {
        await jest.advanceTimersByTimeAsync(1_000)
      })
      store.ingestSnapshot(snapshotWithCommitted('Now let us turn our hearts together'))
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0)
      })
      expect(useLiveSuggestionStore.getState().cards.map((c) => c.canonicalVerseId)).toEqual([
        'JHN.3.16'
      ])

      await act(async () => {
        await jest.advanceTimersByTimeAsync(7_000)
      })
      store.ingestSnapshot(snapshotWithCommitted('Romans chapter eight verse twenty eight'))
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0)
      })
      expect(useLiveSuggestionStore.getState().cards.map((c) => c.canonicalVerseId)).toEqual([
        'ROM.8.28'
      ])
      expect(
        useLiveSuggestionStore.getState().recentCards.some((c) => c.canonicalVerseId === 'JHN.3.16')
      ).toBe(true)
    } finally {
      jest.useRealTimers()
    }
  })

  it('pauses hold expiry while frozenRefId is set and retires expired card on release', async () => {
    jest.useFakeTimers()
    const store = useLiveSuggestionStore.getState()
    const first = searchResult('JHN.3.16', 0.08)
    mockRetrievalSearch.mockResolvedValueOnce(first).mockResolvedValueOnce({
      ...first,
      data: { ...first.data, candidates: [] }
    })
    mockHydrateCanonicalRefs
      .mockResolvedValueOnce({ success: true, data: [hydratedRef('JHN.3.16', 'For God so loved')] })
      .mockResolvedValueOnce({ success: true, data: [] })

    try {
      store.setEnabled(true)
      store.ingestSnapshot(snapshotWithCommitted('John chapter three verse sixteen'))
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0)
      })
      await act(async () => {
        await jest.advanceTimersByTimeAsync(500)
      })
      store.ingestSnapshot(snapshotWithCommitted('Just speaking generally for a moment'))
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0)
      })

      act(() => {
        useLiveSuggestionStore.getState().setFrozenRefId('JHN.3.16')
      })
      await act(async () => {
        await jest.advanceTimersByTimeAsync(12_000)
      })
      expect(useLiveSuggestionStore.getState().cards.map((c) => c.canonicalVerseId)).toEqual([
        'JHN.3.16'
      ])

      act(() => {
        useLiveSuggestionStore.getState().setFrozenRefId(null)
      })
      expect(useLiveSuggestionStore.getState().cards).toEqual([])
      expect(useLiveSuggestionStore.getState().recentCards.map((c) => c.canonicalVerseId)).toEqual([
        'JHN.3.16'
      ])
    } finally {
      jest.useRealTimers()
    }
  })

  it('dismisses a card with a 15s semantic cooldown that an explicit reference bypasses', async () => {
    jest.useFakeTimers()
    const store = useLiveSuggestionStore.getState()
    const semanticHit = searchResult('JHN.3.16', 0.08)
    const refHit = {
      ...semanticHit,
      data: {
        ...semanticHit.data,
        partial: { semantic: false, semanticOutcome: 'reference_resolved' as const },
        candidates: [
          {
            canonicalVerseId: 'JHN.3.16',
            spanEndVerseId: 'JHN.3.16',
            score: 0.08,
            sources: ['reference'],
            chunkIds: []
          }
        ]
      }
    }
    mockRetrievalSearch
      .mockResolvedValueOnce(semanticHit)
      .mockResolvedValueOnce(semanticHit)
      .mockResolvedValueOnce(refHit)
    mockHydrateCanonicalRefs.mockResolvedValue({
      success: true,
      data: [hydratedRef('JHN.3.16', 'For God so loved')]
    })

    try {
      store.setEnabled(true)
      store.ingestSnapshot(snapshotWithCommitted('For God so loved the world'))
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0)
      })
      expect(useLiveSuggestionStore.getState().cards.map((c) => c.canonicalVerseId)).toEqual([
        'JHN.3.16'
      ])

      act(() => {
        useLiveSuggestionStore.getState().dismissCard('JHN.3.16')
      })
      expect(useLiveSuggestionStore.getState().cards).toEqual([])

      // Semantic hit within 15s is suppressed
      await act(async () => {
        await jest.advanceTimersByTimeAsync(1_000)
      })
      store.ingestSnapshot(snapshotWithCommitted('He gave his only begotten son'))
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0)
      })
      expect(useLiveSuggestionStore.getState().cards).toEqual([])

      // Explicit reference bypasses cooldown immediately
      await act(async () => {
        await jest.advanceTimersByTimeAsync(1_000)
      })
      store.ingestSnapshot(snapshotWithCommitted('John chapter three verse sixteen'))
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0)
      })
      expect(useLiveSuggestionStore.getState().cards.map((c) => c.canonicalVerseId)).toEqual([
        'JHN.3.16'
      ])
    } finally {
      jest.useRealTimers()
    }
  })

  it('clears held cards and refreshes semantic readiness status cleanly', async () => {
    mockGetModelStatus
      .mockResolvedValueOnce({
        success: true,
        data: {
          models: [{ isActive: true, modelInstalled: false, indexReady: false }],
          activeSemanticCorpusId: null
        }
      })
      .mockResolvedValueOnce({
        success: true,
        data: {
          models: [{ isActive: true, modelInstalled: true, indexReady: true }],
          activeSemanticCorpusId: 'corpus-1'
        }
      })

    await useLiveSuggestionStore.getState().refreshSemanticStatus()
    expect(useLiveSuggestionStore.getState().semanticStatus).toBe('unavailable')

    await useLiveSuggestionStore.getState().refreshSemanticStatus()
    expect(useLiveSuggestionStore.getState().semanticStatus).toBe('ready')

    useLiveSuggestionStore.getState().setEnabled(false)
    expect(useLiveSuggestionStore.getState().cards).toEqual([])
  })

  it('refreshes heldUntilMs and schedules expiry when recalling a recent card', async () => {
    jest.useFakeTimers()
    try {
      const expiredCard = {
        ...hydratedRef('JHN.3.16', 'For God so loved'),
        referenceLabel: 'John 3:16',
        snippet: 'For God so loved',
        visible: true,
        promotedAtMs: Date.now() - 20_000,
        dwellRemainingMs: 0,
        heldUntilMs: Date.now() - 10_000,
        hydrated: hydratedRef('JHN.3.16', 'For God so loved')
      }
      act(() => {
        useLiveSuggestionStore.setState({ recentCards: [expiredCard] })
        useLiveSuggestionStore.getState().recallRecent(expiredCard)
      })
      const recalled = useLiveSuggestionStore.getState().cards[0]
      expect(recalled?.canonicalVerseId).toBe('JHN.3.16')
      expect(recalled?.heldUntilMs).toBeGreaterThan(Date.now())

      await act(async () => {
        await jest.advanceTimersByTimeAsync(10_000)
      })
      expect(useLiveSuggestionStore.getState().cards).toEqual([])
      expect(useLiveSuggestionStore.getState().recentCards.map((c) => c.canonicalVerseId)).toEqual([
        'JHN.3.16'
      ])
    } finally {
      jest.useRealTimers()
    }
  })

  it('clears a stale unavailable semanticStatus when live search returns included', async () => {
    mockGetModelStatus.mockResolvedValueOnce({
      success: true,
      data: {
        models: [{ isActive: true, modelInstalled: false, indexReady: false }],
        activeSemanticCorpusId: null
      }
    })
    mockRetrievalSearch.mockResolvedValueOnce(searchResult('JHN.3.16', 0.08))
    mockHydrateCanonicalRefs.mockResolvedValueOnce({
      success: true,
      data: [hydratedRef('JHN.3.16', 'For God so loved')]
    })

    await useLiveSuggestionStore.getState().refreshSemanticStatus()
    expect(useLiveSuggestionStore.getState().semanticStatus).toBe('unavailable')

    useLiveSuggestionStore.setState({ enabled: true })
    useLiveSuggestionStore
      .getState()
      .ingestSnapshot(snapshotWithCommitted('John chapter three verse sixteen'))
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(useLiveSuggestionStore.getState().semanticStatus).toBe('ready')
  })

  it('reports unavailable when an active model has artifactsInstalled but activeSemanticCorpusId is null', async () => {
    mockGetModelStatus.mockResolvedValueOnce({
      success: true,
      data: {
        models: [
          {
            isActive: true,
            modelInstalled: true,
            indexReady: false,
            artifactsInstalled: ['int8'],
            phase: 'active'
          }
        ],
        activeSemanticCorpusId: null
      }
    })

    await useLiveSuggestionStore.getState().refreshSemanticStatus()
    expect(useLiveSuggestionStore.getState().semanticStatus).toBe('unavailable')
  })
})

describe('VRS-356 sequential sub-query execution & multi-reference merge', () => {
  beforeEach(() => {
    jest.resetAllMocks()
    act(() => {
      useLiveSuggestionStore.getState().setEnabled(false)
      useLiveSuggestionStore.getState().reset()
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

  it('executes subQueries sequentially, surfaces all scriptures in order, and preserves reference cooldown bypass', async () => {
    const store = useLiveSuggestionStore.getState()
    const johnResult = {
      ...searchResult('JHN.3.16', 0.08),
      data: {
        ...searchResult('JHN.3.16', 0.08).data,
        partial: { semantic: false, semanticOutcome: 'reference_resolved' as const }
      }
    }
    const semanticResult = {
      ...searchResult('GEN.1.1', 0.05),
      data: {
        candidates: [
          {
            canonicalVerseId: 'GEN.1.1',
            spanEndVerseId: 'GEN.1.1',
            score: 0.05,
            sources: ['semantic'],
            chunkIds: ['c1']
          }
        ],
        partial: { semantic: true, semanticOutcome: 'included' as const }
      }
    }
    const romansResult = {
      ...searchResult('ROM.8.28', 0.08),
      data: {
        candidates: [
          {
            canonicalVerseId: 'ROM.8.28',
            spanEndVerseId: 'ROM.8.28',
            score: 0.08,
            sources: ['reference'],
            chunkIds: []
          },
          // Duplicate JHN.3.16 with lower score should not duplicate cards
          {
            canonicalVerseId: 'JHN.3.16',
            spanEndVerseId: 'JHN.3.16',
            score: 0.03,
            sources: ['reference'],
            chunkIds: []
          }
        ],
        partial: { semantic: false, semanticOutcome: 'reference_resolved' as const }
      }
    }

    // Dismiss JHN.3.16 first to verify referenceResolvedIds bypasses cooldown even when another clause returned semanticOutcome='included'
    mockRetrievalSearch.mockResolvedValueOnce(johnResult)
    mockHydrateCanonicalRefs.mockResolvedValueOnce({
      success: true,
      data: [hydratedRef('JHN.3.16', 'For God so loved the world')]
    })
    store.setEnabled(true)
    store.ingestSnapshot(snapshotWithCommitted('John 3:16'))
    await new Promise((r) => setTimeout(r, 15))
    store.dismissCard('JHN.3.16')
    expect(useLiveSuggestionStore.getState().cards).toHaveLength(0)

    mockRetrievalSearch.mockReset()
    mockHydrateCanonicalRefs.mockReset()
    const fillerResult = {
      ...searchResult('GEN.1.1', 0.01),
      data: { candidates: [], partial: { semantic: true, semanticOutcome: 'included' as const } }
    }
    mockRetrievalSearch
      .mockResolvedValueOnce(johnResult)
      .mockResolvedValueOnce(fillerResult)
      .mockResolvedValueOnce(semanticResult)
      .mockResolvedValueOnce(romansResult)
    mockHydrateCanonicalRefs.mockResolvedValueOnce({
      success: true,
      data: [
        hydratedRef('JHN.3.16', 'For God so loved the world'),
        hydratedRef('GEN.1.1', 'In the beginning God created'),
        hydratedRef('ROM.8.28', 'All things work together for good')
      ]
    })

    const filler = Array.from({ length: 26 }, (_, i) => `Word${i}`).join(' ')
    const longParagraph = `Turn to John 3:16. ${filler}. In the beginning God created the heavens and the earth. Also read Romans 8:28.`
    const base = snapshotWithCommitted(longParagraph, true)
    store.ingestSnapshot({
      ...base,
      revision: {
        previousCommitted: 'John 3:16',
        committedText: longParagraph
      },
      policyId: 'streaming-direct'
    })

    await new Promise((r) => setTimeout(r, 20))

    expect(mockRetrievalSearch).toHaveBeenCalledTimes(4)
    expect(mockHydrateCanonicalRefs).toHaveBeenCalledTimes(1)
    const cardIds = useLiveSuggestionStore.getState().cards.map((c) => c.canonicalVerseId)
    expect(cardIds).toContain('JHN.3.16')
    expect(cardIds).toContain('GEN.1.1')
    expect(cardIds).toContain('ROM.8.28')
    expect(new Set(cardIds).size).toBe(3)
    store.reset()
  })

  it('handles partial sub-query failures, total sub-query failure, generation cancellation, and non-ref cooldown isolation', async () => {
    const store = useLiveSuggestionStore.getState()
    const johnResult = {
      ...searchResult('JHN.3.16', 0.08),
      data: {
        ...searchResult('JHN.3.16', 0.08).data,
        partial: { semantic: false, semanticOutcome: 'reference_resolved' as const }
      }
    }
    const genSemantic = {
      ...searchResult('GEN.1.1', 0.07),
      data: {
        candidates: [
          {
            canonicalVerseId: 'GEN.1.1',
            spanEndVerseId: 'GEN.1.1',
            score: 0.07,
            sources: ['semantic'],
            chunkIds: ['c1']
          }
        ],
        partial: { semantic: true, semanticOutcome: 'included' as const }
      }
    }

    // 1. Dismiss non-reference GEN.1.1 -> subQuery 2 reference_resolved MUST NOT let GEN.1.1 bypass cooldown
    store.setEnabled(true)
    mockRetrievalSearch.mockResolvedValueOnce(genSemantic)
    mockHydrateCanonicalRefs.mockResolvedValueOnce({
      success: true,
      data: [hydratedRef('GEN.1.1', 'In the beginning')]
    })
    store.ingestSnapshot(
      snapshotWithCommitted('In the beginning God created the heavens and the earth')
    )
    await new Promise((r) => setTimeout(r, 15))
    store.dismissCard('GEN.1.1')

    mockRetrievalSearch.mockReset()
    mockHydrateCanonicalRefs.mockReset()
    // 2. Partial failure: subQuery 1 returns GEN.1.1 (semantic), subQuery 2 fails, subQuery 3 returns JHN.3.16 (reference_resolved)
    mockRetrievalSearch
      .mockResolvedValueOnce(genSemantic)
      .mockResolvedValueOnce({ success: false, error: { code: 'ERR', message: 'timeout' } })
      .mockResolvedValueOnce(johnResult)
    mockHydrateCanonicalRefs.mockResolvedValueOnce({
      success: true,
      data: [
        hydratedRef('GEN.1.1', 'In the beginning'),
        hydratedRef('JHN.3.16', 'For God so loved')
      ]
    })

    const filler = Array.from({ length: 26 }, (_, i) => `Word${i}`).join(' ')
    const para = `In the beginning God created the heavens and the earth. ${filler}. Also read John 3:16.`
    store.ingestSnapshot({
      ...snapshotWithCommitted(para, true),
      revision: {
        previousCommitted: 'Genesis one one',
        committedText: para
      },
      policyId: 'streaming-direct'
    })
    await new Promise((r) => setTimeout(r, 20))
    const idsAfterPartial = useLiveSuggestionStore.getState().cards.map((c) => c.canonicalVerseId)
    expect(idsAfterPartial).toEqual(['JHN.3.16'])
    expect(useLiveSuggestionStore.getState().lastError).toBeNull()

    // 3. Total sub-query failure sets lastError
    mockRetrievalSearch.mockReset()
    mockRetrievalSearch.mockResolvedValue({
      success: false,
      error: { code: 'ERR', message: 'all failed' }
    })
    const paraFail = `${para} Turn to Romans 8:28. ${filler}. Also Psalm 23:1.`
    store.ingestSnapshot({
      ...snapshotWithCommitted(paraFail, true),
      revision: { previousCommitted: para, committedText: paraFail },
      policyId: 'streaming-direct'
    })
    await new Promise((r) => setTimeout(r, 20))
    expect(useLiveSuggestionStore.getState().lastError).toBe('all failed')

    // 4. Mid-loop generation cancellation aborts stale sub-query loop cleanly
    mockRetrievalSearch.mockReset()
    mockHydrateCanonicalRefs.mockReset()
    let releaseFirst!: (v: unknown) => void
    mockRetrievalSearch.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          releaseFirst = resolve
        })
    )
    const paraCancel = `${paraFail} Turn to Mark 16:15. ${filler}. Also Luke 1:37.`
    store.ingestSnapshot({
      ...snapshotWithCommitted(paraCancel, true),
      revision: { previousCommitted: paraFail, committedText: paraCancel },
      policyId: 'streaming-direct'
    })
    store.reset()
    releaseFirst(johnResult)
    await new Promise((r) => setTimeout(r, 15))
    expect(mockRetrievalSearch).toHaveBeenCalledTimes(1)
    expect(useLiveSuggestionStore.getState().cards).toHaveLength(0)

    // 5. Degraded semanticOutcome ('unavailable') is preserved when another subQuery is 'reference_resolved'
    mockRetrievalSearch.mockReset()
    mockHydrateCanonicalRefs.mockReset()
    const unavailableSemantic = {
      ...searchResult('GEN.1.1', 0.01),
      data: {
        candidates: [],
        partial: { semantic: true, semanticOutcome: 'unavailable' as const }
      }
    }
    store.setEnabled(true)
    mockRetrievalSearch.mockResolvedValueOnce(johnResult).mockResolvedValueOnce(unavailableSemantic)
    mockHydrateCanonicalRefs.mockResolvedValueOnce({
      success: true,
      data: [hydratedRef('JHN.3.16', 'For God so loved')]
    })
    const mixedPara = `Turn to John 3:16. In the beginning God created the heavens and the earth.`
    store.ingestSnapshot({
      ...snapshotWithCommitted(mixedPara, true),
      revision: { previousCommitted: '', committedText: mixedPara },
      policyId: 'streaming-direct'
    })
    await new Promise((r) => setTimeout(r, 20))
    expect(useLiveSuggestionStore.getState().diagnostics.semanticOutcome).toBe('unavailable')
    expect(useLiveSuggestionStore.getState().semanticStatus).toBe('unavailable')
    store.reset()
  })
})
