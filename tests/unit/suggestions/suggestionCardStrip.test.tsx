import { act, fireEvent, render, screen, within } from '@testing-library/react'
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
        frozenRefId: null,
        enabled: true,
        semanticStatus: 'ready',
        holdWindowMs: 10_000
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

  it('keeps three pinned passages through eviction and filters by real takes', async () => {
    const store = useLiveSuggestionStore.getState()
    const rows = Array.from({ length: 20 }, (_, i) => ({
      ...card,
      canonicalVerseId: String(i),
      referenceLabel: 'Passage ' + i
    }))
    act(() => {
      rows.slice(0, 4).forEach((c) => store.togglePin(c))
      rows.slice(4).forEach((c) => {
        useLiveSuggestionStore.setState({ cards: [c] })
        store.markPresented(c.canonicalVerseId)
      })
    })
    expect(useLiveSuggestionStore.getState().recentCards).toHaveLength(15)
    render(<SuggestionCardStrip onAccept={jest.fn()} />)
    expect(screen.getByText('Passage 0')).toBeTruthy()
    fireEvent.click(screen.getByText(/Recent/))
    expect(within(screen.getByTestId('recent-passages')).getAllByText(/^Passage /)).toHaveLength(10)
    expect(screen.getByText('Passage 0')).toBeVisible()
    fireEvent.click(screen.getByText('Shown'))
    expect(screen.queryByText('Passage 0')).toBeNull()
    expect(screen.getAllByRole('img', { name: 'Shown' })).toHaveLength(10)
    expect(useLiveSuggestionStore.getState().recentCards).toHaveLength(15)
  })

  it('keeps focus on Recent controls without accepting the live card on Enter', async () => {
    const user = userEvent.setup()
    const accept = jest.fn()
    const outer = jest.fn()
    render(
      <div onKeyDown={outer}>
        <SuggestionCardStrip onAccept={accept} />
      </div>
    )
    screen.getByRole('button', { name: 'Recent (1)' }).focus()
    await user.keyboard('{Enter}')
    screen.getByRole('button', { name: 'Shown' }).focus()
    await user.keyboard('{Enter}')
    expect(screen.getByText('No passages shown yet')).toBeVisible()
    expect(screen.getByTestId('suggestion-card-JHN.3.16')).toBeVisible()
    expect(outer).not.toHaveBeenCalled()
    expect(accept).not.toHaveBeenCalled()
  })

  it('passes blackout, freeze and save through history controls while keeping activation local', () => {
    const outer = jest.fn()
    const accept = jest.fn()
    render(
      <div onKeyDown={outer}>
        <SuggestionCardStrip onAccept={accept} />
      </div>
    )
    const trigger = screen.getByRole('button', { name: 'Recent (1)' })
    fireEvent.click(trigger)
    for (const control of [
      trigger,
      ...['All', 'Shown', 'John 3:15', 'Pin John 3:15'].map((name) =>
        screen.getByRole('button', { name })
      )
    ]) {
      outer.mockClear()
      fireEvent.keyDown(control, { key: 'Enter' })
      fireEvent.keyDown(control, { key: ' ' })
      expect(outer).not.toHaveBeenCalled()
      for (const key of ['b', 'e', 's'])
        fireEvent.keyDown(control, { key, ctrlKey: true, shiftKey: key === 'e' })
      expect(outer).toHaveBeenCalledTimes(3)
    }
    expect(accept).not.toHaveBeenCalled()
  })

  it('accepts the focused verse exactly once after reranking and ignores held Enter', async () => {
    const accept = jest.fn()
    const other = { ...card, canonicalVerseId: 'JHN.3.17', referenceLabel: 'John 3:17' }
    useLiveSuggestionStore.setState({ cards: [card, other] })
    render(<SuggestionCardStrip onAccept={accept} />)
    const target = screen.getByTestId('suggestion-card-JHN.3.17')
    act(() => target.focus())
    act(() => useLiveSuggestionStore.setState({ cards: [other, card] }))
    expect(target).toHaveFocus()
    fireEvent.keyDown(target, { key: 'Enter' })
    fireEvent.keyDown(target, { key: 'Enter', repeat: true })
    expect(accept).toHaveBeenCalledTimes(1)
    expect(accept.mock.calls[0][0].canonicalVerseId).toBe('JHN.3.17')
  })

  it('recalls a decayed card from recent suggestions', async () => {
    const user = userEvent.setup()
    render(<SuggestionCardStrip onAccept={jest.fn()} />)

    await user.click(screen.getByRole('button', { name: /Recent \(1\)/i }))
    await user.click(screen.getByRole('button', { name: 'John 3:15' }))

    expect(useLiveSuggestionStore.getState().cards[0]?.origin).toBe('manual-recall')
  })

  it('freezes on hover, pauses the hold countdown bar, and dismisses via the close button (VRS-354)', async () => {
    const user = userEvent.setup()
    act(() => {
      useLiveSuggestionStore.setState({
        cards: [{ ...card, heldUntilMs: Date.now() + 10_000 }]
      })
    })

    render(<SuggestionCardStrip onAccept={jest.fn()} />)

    const suggestionCard = screen.getByTestId('suggestion-card-JHN.3.16')
    expect(suggestionCard).toHaveAttribute('data-held', 'true')

    const holdBar = screen.getByTestId('suggestion-hold-bar-JHN.3.16')
    expect(holdBar.style.animationPlayState).toBe('running')

    await user.hover(suggestionCard)
    expect(useLiveSuggestionStore.getState().frozenRefId).toBe('JHN.3.16')
    expect(holdBar.style.animationPlayState).toBe('paused')

    await user.unhover(suggestionCard)
    expect(useLiveSuggestionStore.getState().frozenRefId).toBeNull()

    await user.click(screen.getByTestId('suggestion-dismiss-JHN.3.16'))
    expect(useLiveSuggestionStore.getState().cards).toEqual([])
  })

  it('shows a non-intrusive semantic-not-ready cue when live listening is enabled and semantic index is unavailable', () => {
    act(() => {
      useLiveSuggestionStore.setState({
        enabled: true,
        semanticStatus: 'unavailable'
      })
    })

    render(<SuggestionCardStrip onAccept={jest.fn()} />)
    expect(screen.getByTestId('suggestion-semantic-status-cue')).toBeInTheDocument()
  })

  it('keeps a hovered card frozen through pointerdown/pointerup so click-to-accept works after hold expiry', async () => {
    const user = userEvent.setup()
    const onAccept = jest.fn()
    act(() => {
      useLiveSuggestionStore.setState({
        cards: [{ ...card, heldUntilMs: Date.now() - 1_000 }]
      })
    })

    render(<SuggestionCardStrip onAccept={onAccept} />)

    const suggestionCard = screen.getByTestId('suggestion-card-JHN.3.16')
    await user.hover(suggestionCard)
    expect(useLiveSuggestionStore.getState().frozenRefId).toBe('JHN.3.16')

    await user.click(suggestionCard)
    expect(onAccept).toHaveBeenCalledTimes(1)
    expect(useLiveSuggestionStore.getState().frozenRefId).toBe('JHN.3.16')
  })

  it('does not clear frozenRefId for another card when pointerLeave fires on a non-hovered card', async () => {
    const user = userEvent.setup()
    act(() => {
      useLiveSuggestionStore.setState({
        cards: [
          card,
          {
            ...card,
            canonicalVerseId: 'ROM.8.28',
            spanEndVerseId: 'ROM.8.28',
            referenceLabel: 'Romans 8:28'
          }
        ]
      })
    })

    render(<SuggestionCardStrip onAccept={jest.fn()} />)

    await user.hover(screen.getByTestId('suggestion-card-ROM.8.28'))
    expect(useLiveSuggestionStore.getState().frozenRefId).toBe('ROM.8.28')

    fireEvent.pointerLeave(screen.getByTestId('suggestion-card-JHN.3.16'))
    expect(useLiveSuggestionStore.getState().frozenRefId).toBe('ROM.8.28')
  })

  it('clears frozenRefId when unmounted while a card is hovered', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<SuggestionCardStrip onAccept={jest.fn()} />)

    await user.hover(screen.getByTestId('suggestion-card-JHN.3.16'))
    expect(useLiveSuggestionStore.getState().frozenRefId).toBe('JHN.3.16')

    unmount()
    expect(useLiveSuggestionStore.getState().frozenRefId).toBeNull()
  })

  it('renders a solid bg-primary hold bar and omits the obsolete dwell text (VRS-354 fix)', () => {
    act(() => {
      useLiveSuggestionStore.setState({
        cards: [{ ...card, dwellRemainingMs: 3_000, heldUntilMs: Date.now() + 10_000 }]
      })
    })

    render(<SuggestionCardStrip onAccept={jest.fn()} />)

    const holdBar = screen.getByTestId('suggestion-hold-bar-JHN.3.16')
    expect(holdBar).toHaveClass('bg-primary')
    expect(holdBar).not.toHaveClass('bg-primary/70')
    expect(screen.queryByText(/dwell/i)).not.toBeInTheDocument()
  })
})
