/** @jest-environment jsdom */
import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { SuggestionCardStrip } from '../../../src/renderer/src/components/suggestions/SuggestionCardStrip'
import { OutputPreviewColumn } from '../../../src/renderer/src/components/workspace/OutputPreviewColumn'
import { useBibleStore } from '../../../src/renderer/src/stores/bibleStore'
import { useLiveSuggestionStore } from '../../../src/renderer/src/stores/liveSuggestionStore'
import { usePresentationStore } from '../../../src/renderer/src/stores/presentationStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import { emptyStabilizedSnapshot } from '../../../src/shared/transcriptStabilization'
import type { HydratedSuggestion } from '../../../src/shared/liveSuggestions/types'

jest.mock('../../../src/renderer/src/components/workspace/OutputPreview', () => ({
  OutputPreview: () => React.createElement('div', { 'data-testid': 'mock-output-preview' })
}))

jest.mock('../../../src/renderer/src/components/workspace/LyricFollowPanel', () => ({
  LyricFollowPanel: () => null
}))

jest.mock('../../../src/renderer/src/components/workspace/LyricTrackingDiagnosticsPanel', () => ({
  LyricTrackingDiagnosticsPanel: () => null
}))

jest.mock('../../../src/renderer/src/components/timeCode/TimeCodeDiagnosticsPanel', () => ({
  TimeCodeDiagnosticsPanel: () => null
}))

function makeCard(id: string, label: string, score = 0.8): HydratedSuggestion {
  return {
    canonicalVerseId: id,
    spanEndVerseId: id,
    referenceLabel: label,
    snippet: `Snippet for ${label}`,
    score,
    dwellRemainingMs: 0,
    sources: ['reference'],
    promotedAtMs: 1000,
    hydrated: {
      canonicalVerseId: id,
      spanEndVerseId: id,
      bookNumber: 43,
      bookName: 'John',
      chapter: 3,
      verseStart: 16,
      verseEnd: 16,
      text: `Text for ${label}`,
      translationId: 'WEB',
      score,
      sources: ['reference']
    }
  }
}

describe('Live suggestion card lifecycle, + Agenda, and duplicate strip removal (AI-18)', () => {
  beforeEach(() => {
    useLiveSuggestionStore.getState().reset()
    useSettingsStore.setState({
      audioCaptureEnabled: true,
      automationLevel: 'suggestions_only',
      primaryTranslationId: 'WEB',
      autoAddLiveSuggestionsToAgenda: false
    })
  })

  it('clears both cards and recentCards on reset() and setEnabled(false)', () => {
    const c1 = makeCard('GEN.5.1', 'Genesis 5:1')
    const c2 = makeCard('GEN.50.1', 'Genesis 50:1')
    useLiveSuggestionStore.setState({ enabled: true, cards: [c2], recentCards: [c1] })

    useLiveSuggestionStore.getState().reset()
    expect(useLiveSuggestionStore.getState().cards).toEqual([])
    expect(useLiveSuggestionStore.getState().recentCards).toEqual([])

    useLiveSuggestionStore.setState({ enabled: true, cards: [c2], recentCards: [c1] })
    useLiveSuggestionStore.getState().setEnabled(false)
    expect(useLiveSuggestionStore.getState().cards).toEqual([])
    expect(useLiveSuggestionStore.getState().recentCards).toEqual([])
  })

  it('renders + Agenda button on SuggestionCardStrip and invokes onAddToAgenda without triggering onAccept', () => {
    const c1 = makeCard('JHN.3.16', 'John 3:16')
    useLiveSuggestionStore.setState({ enabled: true, cards: [c1], recentCards: [] })

    const onAccept = jest.fn()
    const onAddToAgenda = jest.fn()
    render(React.createElement(SuggestionCardStrip, { onAccept, onAddToAgenda }))

    const addBtn = screen.getByTestId('suggestion-add-agenda-JHN.3.16')
    fireEvent.click(addBtn)
    expect(onAddToAgenda).toHaveBeenCalledTimes(1)
    expect(onAccept).not.toHaveBeenCalled()
  })

  it('does not render a duplicate SuggestionCardStrip inside OutputPreviewColumn', () => {
    const c1 = makeCard('JHN.3.16', 'John 3:16')
    useLiveSuggestionStore.setState({ enabled: true, cards: [c1], recentCards: [] })

    render(React.createElement(OutputPreviewColumn, {}))
    expect(screen.queryByLabelText('Scripture suggestions')).toBeNull()
  })

  it('replaces active cards with current trigger matches and moves displaced cards to recentCards', async () => {
    const searchMock = jest
      .fn()
      .mockResolvedValueOnce({
        success: true,
        data: {
          candidates: [
            {
              canonicalVerseId: 'GEN.5.1',
              spanEndVerseId: 'GEN.5.1',
              score: 0.9,
              sources: ['reference'],
              sourceRanks: { reference: 1 },
              chunkIds: []
            },
            {
              canonicalVerseId: 'ISA.4.1',
              spanEndVerseId: 'ISA.4.1',
              score: 0.8,
              sources: ['semantic'],
              sourceRanks: { semantic: 1 },
              chunkIds: []
            }
          ],
          partial: { semantic: false, semanticOutcome: 'included' }
        }
      })
      .mockResolvedValueOnce({
        success: true,
        data: {
          candidates: [
            {
              canonicalVerseId: 'GEN.50.1',
              spanEndVerseId: 'GEN.50.1',
              score: 0.95,
              sources: ['reference'],
              sourceRanks: { reference: 1 },
              chunkIds: []
            }
          ],
          partial: { semantic: false, semanticOutcome: 'included' }
        }
      })

    const hydrateMock = jest
      .fn()
      .mockImplementation(async (_t: string, refs: Array<{ canonicalVerseId: string }>) => ({
        success: true,
        data: refs.map((r) => makeCard(r.canonicalVerseId, r.canonicalVerseId).hydrated)
      }))

    ;(window as unknown as { api: unknown }).api = {
      retrieval: { search: searchMock },
      bible: { hydrateCanonicalRefs: hydrateMock }
    }

    useLiveSuggestionStore.setState({ enabled: true, cards: [], recentCards: [] })
    const snap1 = {
      ...emptyStabilizedSnapshot(),
      display: { committedText: 'Genesis 5:1', provisionalTail: '' },
      retrieval: { committedText: 'Genesis 5:1' },
      revision: { previousCommitted: '', committedText: 'Genesis 5:1' }
    }
    useLiveSuggestionStore.getState().ingestSnapshot(snap1)
    await new Promise((r) => setTimeout(r, 20))
    expect(useLiveSuggestionStore.getState().cards.map((c) => c.canonicalVerseId)).toEqual([
      'GEN.5.1',
      'ISA.4.1'
    ])

    const snap2 = {
      ...emptyStabilizedSnapshot(),
      display: { committedText: 'Genesis 5:1 Genesis 50:1', provisionalTail: '' },
      retrieval: { committedText: 'Genesis 5:1 Genesis 50:1' },
      revision: { previousCommitted: 'Genesis 5:1', committedText: 'Genesis 5:1 Genesis 50:1' }
    }
    useLiveSuggestionStore.getState().ingestSnapshot(snap2)
    await new Promise((r) => setTimeout(r, 20))

    expect(useLiveSuggestionStore.getState().cards.map((c) => c.canonicalVerseId)).toEqual([
      'GEN.50.1'
    ])
    expect(useLiveSuggestionStore.getState().recentCards.map((c) => c.canonicalVerseId)).toEqual([
      'GEN.5.1',
      'ISA.4.1'
    ])
  })

  it('adds suggestion to agenda via addCardToAgenda and auto-adds on acceptCard when enabled', async () => {
    useBibleStore.setState({
      installedBibles: [{ id: 'WEB', name: 'World English Bible', language: 'en' } as never]
    })
    ;(window as unknown as { api: unknown }).api = {
      bible: {
        getVersesByRange: jest.fn().mockResolvedValue({
          success: true,
          data: [{ id: 'v1', bookNumber: 43, chapter: 3, verse: 16, text: 'For God so loved' }]
        })
      }
    }

    const card = makeCard('JHN.3.16', 'John 3:16')
    const onPreview = jest.fn()
    const onAddToAgenda = jest.fn()

    await useLiveSuggestionStore.getState().addCardToAgenda(card, onAddToAgenda)
    expect(onAddToAgenda).toHaveBeenCalledTimes(1)
    expect(onPreview).not.toHaveBeenCalled()

    onAddToAgenda.mockClear()
    useSettingsStore.setState({ autoAddLiveSuggestionsToAgenda: true })
    await useLiveSuggestionStore.getState().acceptCard(card, onPreview, onAddToAgenda)
    expect(onPreview).toHaveBeenCalledTimes(1)
    expect(onAddToAgenda).toHaveBeenCalledTimes(1)
  })

  it('allows acceptCard to update liveSlideId in direct-live mode while still guarding preview-live mode', async () => {
    useBibleStore.setState({
      installedBibles: [{ id: 'WEB', name: 'World English Bible', language: 'en' } as never]
    })
    ;(window as unknown as { api: unknown }).api = {
      bible: {
        getVersesByRange: jest.fn().mockResolvedValue({
          success: true,
          data: [{ id: 'v1', bookNumber: 43, chapter: 3, verse: 16, text: 'For God so loved' }]
        })
      }
    }

    const card = makeCard('JHN.3.16', 'John 3:16')
    usePresentationStore.setState({ liveSlideId: 'old-live-slide' })

    // In preview-live mode, mutating liveSlideId inside onPreview is rejected
    useSettingsStore.setState({ presentationMode: 'preview-live' })
    const blocked = await useLiveSuggestionStore.getState().acceptCard(card, () => {
      usePresentationStore.setState({ liveSlideId: 'mutated-live-slide' })
    })
    expect(blocked).toBe(false)
    expect(useLiveSuggestionStore.getState().lastError).toContain(
      'Accept must not change the live slide'
    )

    // In direct-live mode, updating liveSlideId inside onPreview succeeds
    usePresentationStore.setState({ liveSlideId: 'old-live-slide' })
    useSettingsStore.setState({ presentationMode: 'direct-live' })
    useLiveSuggestionStore.setState({ cards: [card], recentCards: [], lastError: null })
    const accepted = await useLiveSuggestionStore.getState().acceptCard(card, (_title, slides) => {
      usePresentationStore.setState({ liveSlideId: slides[0]?.id ?? 'new-live-slide' })
    })
    expect(accepted).toBe(true)
    expect(useLiveSuggestionStore.getState().lastError).toBeNull()
    expect(useLiveSuggestionStore.getState().cards).toHaveLength(0)
    expect(useLiveSuggestionStore.getState().recentCards[0]?.canonicalVerseId).toBe('JHN.3.16')
  })
})
