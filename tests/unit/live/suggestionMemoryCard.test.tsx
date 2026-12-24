/**
 * @jest-environment jsdom
 */
import { render, screen, waitFor } from '@testing-library/react'
import { SuggestionCardStrip } from '../../../src/renderer/src/components/suggestions/SuggestionCardStrip'
import { useLiveSuggestionStore } from '../../../src/renderer/src/stores/liveSuggestionStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'

describe('AI-20 Memory Suggestion card & direct-reference supersession', () => {
  beforeEach(() => {
    useLiveSuggestionStore.getState().setEnabled(true)
    useLiveSuggestionStore.getState().reset()
    useSettingsStore.setState({ primaryTranslationId: 'kjv' })
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        bible: {
          hydrateCanonicalRefs: jest.fn(
            async (
              _translationId: string,
              refs: Array<{ canonicalVerseId: string; spanEndVerseId: string }>
            ) => {
              const first = refs[0]
              if (first?.canonicalVerseId === 'JHN:3:16') {
                return {
                  success: true,
                  data: [
                    {
                      canonicalVerseId: 'JHN:3:16',
                      spanEndVerseId: 'JHN:3:16',
                      bookNumber: 43,
                      bookName: 'John',
                      bookAbbreviation: 'John',
                      chapter: 3,
                      verseStart: 16,
                      verseEnd: 16,
                      text: 'For God so loved the world...',
                      score: 0.99,
                      sources: ['reference']
                    }
                  ]
                }
              }
              return {
                success: true,
                data: [
                  {
                    canonicalVerseId: '1TI:2:1',
                    spanEndVerseId: '1TI:2:4',
                    bookNumber: 54,
                    bookName: '1 Timothy',
                    bookAbbreviation: '1Ti',
                    chapter: 2,
                    verseStart: 1,
                    verseEnd: 4,
                    text: 'I exhort therefore, that, first of all, supplications...',
                    score: 0.75,
                    sources: ['semantic']
                  }
                ]
              }
            }
          )
        },
        retrieval: {
          search: jest.fn().mockResolvedValue({
            success: true,
            data: {
              candidates: [
                {
                  canonicalVerseId: 'JHN:3:16',
                  spanEndVerseId: 'JHN:3:16',
                  referenceLabel: 'John 3:16',
                  snippet: 'For God so loved the world...',
                  score: 0.99,
                  sources: ['reference'],
                  hydrated: {
                    bookNumber: 43,
                    bookName: 'John',
                    chapter: 3,
                    verseStart: 16,
                    verseEnd: 16
                  }
                }
              ],
              partial: { semantic: false, semanticOutcome: 'ok' }
            }
          })
        }
      }
    })
  })

  it('keeps a legacy disjoint memory hint out of Add, Live and Recent', async () => {
    expect(
      await useLiveSuggestionStore.getState().injectMemorySuggestion({
        canonicalVerseId: 'JHN.3.16',
        spanEndVerseId: 'JHN.3.18',
        referenceLabel: 'John 3:16,18',
        speakerLabel: 'Reader',
        phaseLabel: 'prayer',
        priorServiceCount: 3,
        similarity: 0.9
      })
    ).toBe(false)
    expect(useLiveSuggestionStore.getState().cards).toEqual([])
    expect(useLiveSuggestionStore.getState().recentCards).toEqual([])
    expect(window.api.bible.hydrateCanonicalRefs).not.toHaveBeenCalled()
  })

  it('surfaces a badged Memory Suggestion card and immediately supersedes it on direct spoken reference', async () => {
    const ok = await useLiveSuggestionStore.getState().injectMemorySuggestion({
      canonicalVerseId: '1TI:2:1',
      spanEndVerseId: '1TI:2:4',
      referenceLabel: '1 Timothy 2:1-4',
      speakerLabel: 'Pastor Daniel',
      phaseLabel: 'prayer',
      priorServiceCount: 3,
      similarity: 0.88
    })
    expect(ok).toBe(true)

    render(<SuggestionCardStrip onAccept={jest.fn()} />)
    expect(screen.getByTestId('suggestion-memory-badge')).toHaveTextContent('Memory Suggestion')
    expect(screen.getByTestId('suggestion-memory-speaker')).toHaveTextContent(
      'Often used by Pastor Daniel · prayer'
    )

    // Direct spoken scripture arrives -> immediately supersedes memory card
    useLiveSuggestionStore.getState().ingestSnapshot({
      revision: 1,
      committedSegmentCount: 1,
      display: {
        committedText: 'Let us read John 3:16 together',
        provisionalTail: ''
      },
      retrieval: {
        committedText: 'Let us read John 3:16 together',
        provisionalTail: ''
      }
    } as never)

    await waitFor(() => {
      const cards = useLiveSuggestionStore.getState().cards
      expect(cards.some((c) => c.referenceLabel === 'John 3:16')).toBe(true)
      expect(cards.some((c) => Boolean(c.memoryHint))).toBe(false)
    })
  })
})
