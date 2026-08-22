import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SuggestionCardStrip } from '../../../src/renderer/src/components/suggestions/SuggestionCardStrip'
import { useLiveSuggestionStore } from '../../../src/renderer/src/stores/liveSuggestionStore'

jest.mock('../../../src/renderer/src/keyboard/useKeyboardScope', () => ({
  useKeyboardScope: () => ({
    'data-kbd-scope': 'suggestion-strip',
    tabIndex: 0,
    ref: () => undefined
  })
}))

const card = {
  canonicalVerseId: 'JHN.3.16',
  spanEndVerseId: 'JHN.3.16',
  referenceLabel: 'John 3:16',
  snippet: 'For God so loved the world',
  score: 0.08,
  visible: true,
  promotedAtMs: Date.now(),
  dwellRemainingMs: 0,
  hydrated: {
    canonicalVerseId: 'JHN.3.16',
    spanEndVerseId: 'JHN.3.16',
    bookNumber: 43,
    bookName: 'John',
    chapter: 3,
    verseStart: 16,
    verseEnd: 16,
    endChapter: null,
    text: 'For God so loved the world',
    score: 0.08,
    sources: ['semantic']
  }
}

describe('SuggestionCardStrip', () => {
  beforeEach(() => {
    act(() => {
      useLiveSuggestionStore.setState({
        cards: [card],
        recentCards: [
          {
            ...card,
            canonicalVerseId: 'JHN.3.15',
            spanEndVerseId: 'JHN.3.15',
            referenceLabel: 'John 3:15'
          }
        ],
        frozenRefId: null
      })
    })
  })

  it('freezes card rank updates while pointer is down', async () => {
    const user = userEvent.setup()
    render(<SuggestionCardStrip onAccept={jest.fn()} />)

    const suggestionCard = screen.getByTestId('suggestion-card-JHN.3.16')
    await user.pointer({ keys: '[MouseLeft>]', target: suggestionCard })

    expect(useLiveSuggestionStore.getState().frozenRefId).toBe('JHN.3.16')

    await user.pointer({ keys: '[/MouseLeft]', target: suggestionCard })
    expect(useLiveSuggestionStore.getState().frozenRefId).toBeNull()
  })

  it('recalls a decayed card from recent suggestions', async () => {
    const user = userEvent.setup()
    render(<SuggestionCardStrip onAccept={jest.fn()} />)

    await user.click(screen.getByRole('button', { name: /Recent \(1\)/i }))
    await user.click(screen.getByRole('button', { name: 'John 3:15' }))

    expect(useLiveSuggestionStore.getState().cards[0]?.referenceLabel).toBe('John 3:15')
  })
})
