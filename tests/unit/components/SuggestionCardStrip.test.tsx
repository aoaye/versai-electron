/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { SuggestionCardStrip } from '../../../src/renderer/src/components/suggestions/SuggestionCardStrip'
import { useBibleStore } from '../../../src/renderer/src/stores/bibleStore'
import { useLiveSuggestionStore } from '../../../src/renderer/src/stores/liveSuggestionStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import {
  setTranscriptStabilizerForTests,
  TranscriptStabilizer
} from '../../../src/main/transcription/transcriptStabilizer'

jest.mock('../../../src/renderer/src/hooks/useStabilizedTranscript', () => ({
  useStabilizedTranscript: () => ({
    display: { committedText: 'Read John 3 16 in the KJV', provisionalTail: '' },
    retrieval: { committedText: 'Read John 3 16 in the KJV' },
    revision: null,
    policyId: 'streaming-direct'
  })
}))

describe('SuggestionCardStrip (AI-04)', () => {
  const originalApi = (window as unknown as { api?: unknown }).api

  beforeEach(() => {
    setTranscriptStabilizerForTests(new TranscriptStabilizer())
    useBibleStore.setState({
      installedBibles: [
        {
          id: 'web',
          name: 'World English Bible',
          abbreviation: 'WEB',
          language: 'en',
          translationType: 'literal'
        } as never,
        {
          id: 'kjv',
          name: 'King James Version',
          abbreviation: 'KJV',
          language: 'en',
          translationType: 'literal'
        } as never
      ]
    })
    useSettingsStore.setState({
      primaryTranslationId: 'web',
      secondaryTranslationId: null
    })
    useLiveSuggestionStore.setState({
      cards: [
        {
          canonicalVerseId: 'JHN.3.16',
          referenceLabel: 'John 3:16',
          snippet: 'For God so loved the world...',
          score: 0.95,
          dwellRemainingMs: 0,
          hydrated: {
            canonicalVerseId: 'JHN.3.16',
            bookId: 'JHN',
            bookName: 'John',
            bookNumber: 43,
            chapter: 3,
            verseStart: 16,
            verseEnd: 16,
            text: 'For God so loved the world...',
            translationId: 'web'
          } as never
        }
      ],
      recentCards: []
    })
  })

  afterEach(() => {
    ;(window as unknown as { api?: unknown }).api = originalApi
  })

  it('renders translation pills, switches preview without accepting, and accepts updated card', async () => {
    const hydrateCanonicalRefs = jest.fn(async (translationId: string) => ({
      success: true,
      data: [
        {
          canonicalVerseId: 'JHN.3.16',
          bookId: 'JHN',
          bookName: 'John',
          bookNumber: 43,
          chapter: 3,
          verseStart: 16,
          verseEnd: 16,
          text: 'For God so loved the world, that he gave his only begotten Son...',
          translationId
        }
      ]
    }))
    ;(window as unknown as { api: unknown }).api = {
      bible: { hydrateCanonicalRefs }
    }

    const onAccept = jest.fn()
    render(<SuggestionCardStrip onAccept={onAccept} />)

    const kjvPill = screen.getByTestId('suggestion-pill-JHN.3.16-KJV')
    expect(kjvPill).toBeInTheDocument()
    fireEvent.keyDown(kjvPill, { key: 'Enter' })
    expect(onAccept).not.toHaveBeenCalled()

    fireEvent.click(kjvPill)
    expect(onAccept).not.toHaveBeenCalled()
    await waitFor(() => {
      expect(
        screen.getByText(/For God so loved the world, that he gave his only begotten Son/i)
      ).toBeInTheDocument()
    })

    const cardEl = screen.getByTestId('suggestion-card-JHN.3.16')
    fireEvent.keyDown(cardEl, { key: 'Enter' })
    expect(onAccept).toHaveBeenCalledTimes(1)
    expect(onAccept.mock.calls[0]?.[0]?.hydrated?.translationId).toBe('kjv')
  })

  it('keeps existing snippet gracefully when hydrateCanonicalRefs fails', async () => {
    const hydrateCanonicalRefs = jest.fn(async () => {
      throw new Error('ipc down')
    })
    ;(window as unknown as { api: unknown }).api = {
      bible: { hydrateCanonicalRefs }
    }
    const onAccept = jest.fn()
    render(<SuggestionCardStrip onAccept={onAccept} />)

    fireEvent.click(screen.getByTestId('suggestion-pill-JHN.3.16-KJV'))
    await waitFor(() => {
      expect(hydrateCanonicalRefs).toHaveBeenCalledTimes(1)
    })
    expect(screen.getByText('For God so loved the world...')).toBeInTheDocument()
  })

  it('uses high-contrast semantic theme tokens instead of legacy text-muted/bg-surface-elevated classes (UI-26)', () => {
    render(<SuggestionCardStrip onAccept={jest.fn()} />)

    const region = screen.getByRole('region', { name: 'Scripture suggestions' })
    expect(region.className).toContain('bg-background-elevated')
    expect(region.className).not.toContain('bg-surface-elevated')

    const heading = screen.getByText('Suggestions')
    expect(heading.className).toContain('text-text-secondary')
    expect(heading.className).not.toMatch(/\btext-muted\b/)

    const reference = screen.getByText('John 3:16')
    expect(reference.className).toContain('text-text-primary')

    const snippet = screen.getByText('For God so loved the world...')
    expect(snippet.className).toContain('text-text-secondary')
    expect(snippet.className).not.toMatch(/\btext-muted\b/)
  })
})
