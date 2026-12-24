/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { SuggestionCardStrip } from '../../../src/renderer/src/components/suggestions/SuggestionCardStrip'
import { useOutputStore } from '../../../src/renderer/src/stores/outputStore'
import { useBibleStore } from '../../../src/renderer/src/stores/bibleStore'
import { useLiveSuggestionStore } from '../../../src/renderer/src/stores/liveSuggestionStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import {
  setTranscriptStabilizerForTests,
  TranscriptStabilizer
} from '../../../src/main/transcription/transcriptStabilizer'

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

  it('distinguishes chapter previews from explicit verses in Direct Live', () => {
    useSettingsStore.setState({ presentationMode: 'direct-live' })
    const verse = useLiveSuggestionStore.getState().cards[0]!
    const chapter = {
      ...verse,
      canonicalVerseId: 'JHN.3.1',
      referenceLabel: 'John 3:1',
      chapterOnly: true,
      hydrated: { ...verse.hydrated, canonicalVerseId: 'JHN.3.1', verseStart: 1, verseEnd: 1 }
    }
    useLiveSuggestionStore.setState({ cards: [chapter, verse] })
    const accept = jest.fn()
    render(<SuggestionCardStrip onAccept={accept} />)
    expect(screen.getByText('Verses go live. Chapters open in Preview.')).toBeVisible()
    expect(screen.getByTestId('suggestion-card-JHN.3.16')).toHaveAccessibleName(/Go live with/)
    fireEvent.click(screen.getByRole('button', { name: 'Open chapter and preview John 3:1' }))
    expect(accept).toHaveBeenCalledWith(chapter)
    act(() => useSettingsStore.setState({ presentationMode: 'preview-live' }))
  })

  it('warns when a card can go live and reverts to Preview while frozen', () => {
    useSettingsStore.setState({ presentationMode: 'direct-live' })
    render(<SuggestionCardStrip onAccept={jest.fn()} />)
    expect(screen.getByText('Select a verse to go live')).toBeVisible()
    expect(screen.getByTestId('suggestion-card-JHN.3.16')).toHaveAccessibleName(/Go live with/)
    act(() => useOutputStore.setState({ isFrozen: true }))
    expect(screen.getByTestId('suggestion-card-JHN.3.16')).toHaveAccessibleName(/Preview/)
    act(() => {
      useSettingsStore.setState({ presentationMode: 'preview-live' })
      useOutputStore.setState({ isFrozen: false })
    })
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
    render(<SuggestionCardStrip mentionedTranslation="KJV" onAccept={onAccept} />)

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

  it.each([true, false])(
    'keeps a replacement range when a translation preview resolves (late=%s)',
    async (late) => {
      const original = useLiveSuggestionStore.getState().cards[0]!
      let finish!: () => void
      const hydrateCanonicalRefs = jest.fn().mockImplementation(
        () =>
          new Promise((resolve) => {
            finish = () =>
              resolve({
                success: true,
                data: [{ ...original.hydrated, text: 'Only verse sixteen' }]
              })
          })
      )
      ;(window as unknown as { api: unknown }).api = { bible: { hydrateCanonicalRefs } }
      const onAccept = jest.fn(),
        onAddToAgenda = jest.fn()
      render(
        <SuggestionCardStrip
          mentionedTranslation="KJV"
          onAccept={onAccept}
          onAddToAgenda={onAddToAgenda}
        />
      )
      fireEvent.click(screen.getByTestId('suggestion-pill-JHN.3.16-KJV'))
      if (!late)
        await act(async () => {
          finish()
        })
      const expanded = {
        ...original,
        referenceLabel: 'John 3:16-18',
        spanEndVerseId: 'JHN.3.18',
        snippet: 'Three verses',
        hydrated: { ...original.hydrated, spanEndVerseId: 'JHN.3.18', verseEnd: 18 }
      }
      act(() => {
        useLiveSuggestionStore.setState({ cards: [expanded] })
      })
      if (late)
        await act(async () => {
          finish()
        })
      expect(screen.getByText('Three verses')).toBeVisible()
      fireEvent.click(screen.getByTestId('suggestion-add-agenda-JHN.3.16'))
      fireEvent.click(screen.getByTestId('suggestion-card-JHN.3.16'))
      expect(onAddToAgenda).toHaveBeenCalledWith(expanded)
      expect(onAccept).toHaveBeenCalledWith(expanded)
    }
  )

  it('keeps existing snippet gracefully when hydrateCanonicalRefs fails', async () => {
    const hydrateCanonicalRefs = jest.fn(async () => {
      throw new Error('ipc down')
    })
    ;(window as unknown as { api: unknown }).api = {
      bible: { hydrateCanonicalRefs }
    }
    const onAccept = jest.fn()
    render(<SuggestionCardStrip mentionedTranslation="KJV" onAccept={onAccept} />)

    fireEvent.click(screen.getByTestId('suggestion-pill-JHN.3.16-KJV'))
    await waitFor(() => {
      expect(hydrateCanonicalRefs).toHaveBeenCalledTimes(1)
    })
    expect(screen.getByText('For God so loved the world...')).toBeInTheDocument()
  })

  it('uses high-contrast semantic theme tokens instead of legacy text-muted/bg-surface-elevated classes (UI-26)', () => {
    render(<SuggestionCardStrip mentionedTranslation="KJV" onAccept={jest.fn()} />)

    const region = screen.getByRole('region', { name: 'Scripture suggestions' })
    expect(region.className).toContain('bg-background-elevated')
    expect(region.className).not.toContain('bg-surface-elevated')

    expect(screen.queryByText('Suggestions')).toBeNull()

    const reference = screen.getByText('John 3:16')
    expect(reference.className).toContain('text-text-primary')

    const snippet = screen.getByText('For God so loved the world...')
    expect(snippet.className).toContain('text-text-secondary')
    expect(snippet.className).not.toMatch(/\btext-muted\b/)
  })

  it('renders 4px hold bar, past card styling, Also possible group divider, and diagnostics-gated score (VRS-357/358/359)', () => {
    const onAccept = jest.fn()
    act(() => {
      useSettingsStore.setState({ liveSuggestionDiagnosticsEnabled: false })
      useLiveSuggestionStore.setState({
        cards: [
          {
            canonicalVerseId: 'MAT.7.7',
            spanEndVerseId: 'MAT.7.7',
            referenceLabel: 'Matthew 7:7',
            snippet: 'Ask, and it shall be given you',
            score: 0.85,
            heldUntilMs: Date.now() + 10_000,
            cardState: 'current',
            groupId: 'g1',
            groupRole: 'leader',
            visible: true,
            promotedAtMs: Date.now(),
            dwellRemainingMs: 10_000,
            hydrated: {
              bookId: 'MAT',
              bookName: 'Matthew',
              chapter: 7,
              verse: 7,
              canonicalVerseId: 'MAT.7.7',
              text: 'Ask, and it shall be given you'
            }
          },
          {
            canonicalVerseId: 'LUK.11.9',
            spanEndVerseId: 'LUK.11.9',
            referenceLabel: 'Luke 11:9',
            snippet: 'And I say unto you, Ask',
            score: 0.78,
            heldUntilMs: Date.now() + 10_000,
            cardState: 'current',
            groupId: 'g1',
            groupRole: 'alternative',
            visible: true,
            promotedAtMs: Date.now(),
            dwellRemainingMs: 10_000,
            hydrated: {
              bookId: 'LUK',
              bookName: 'Luke',
              chapter: 11,
              verse: 9,
              canonicalVerseId: 'LUK.11.9',
              text: 'And I say unto you, Ask'
            }
          },
          {
            canonicalVerseId: 'JHN.3.16',
            spanEndVerseId: 'JHN.3.16',
            referenceLabel: 'John 3:16',
            snippet: 'For God so loved the world',
            score: 0.9,
            heldUntilMs: Date.now() + 4_000,
            cardState: 'past',
            groupId: 'g0',
            groupRole: 'leader',
            visible: true,
            promotedAtMs: Date.now() - 6_000,
            dwellRemainingMs: 4_000,
            hydrated: {
              bookId: 'JHN',
              bookName: 'John',
              chapter: 3,
              verse: 16,
              canonicalVerseId: 'JHN.3.16',
              text: 'For God so loved the world'
            }
          }
        ]
      })
    })

    const { getByTestId, queryByTestId } = render(
      <SuggestionCardStrip mentionedTranslation="KJV" onAccept={onAccept} />
    )

    const bar = getByTestId('suggestion-hold-bar-MAT.7.7')
    expect(bar.className).toContain('h-1')
    expect(bar.style.animation).toContain('versai-hold-drain')
    expect(bar.style.animation).toContain('versai-hold-urgent')

    expect(getByTestId('suggestion-group-divider')).toHaveTextContent('Also possible')
    expect(getByTestId('suggestion-card-LUK.11.9')).toHaveAttribute(
      'data-group-role',
      'alternative'
    )
    expect(queryByTestId('suggestion-score-MAT.7.7')).toBeNull()

    const pastCard = getByTestId('suggestion-card-JHN.3.16')
    expect(pastCard).toHaveAttribute('data-card-state', 'past')
    expect(pastCard.className).toContain('border-dashed')
    expect(pastCard.className).toContain('border-2')
    expect(pastCard.className).toContain('opacity-55')
    expect(pastCard.className).toContain('h-[7rem]')
    expect(getByTestId('suggestion-card-MAT.7.7').className).toContain('h-[8.5rem]')
    fireEvent.click(pastCard)
    expect(onAccept).toHaveBeenCalled()

    act(() => {
      useSettingsStore.setState({ liveSuggestionDiagnosticsEnabled: true })
    })
    expect(getByTestId('suggestion-score-MAT.7.7')).toHaveTextContent('score 0.850')
  })
})
