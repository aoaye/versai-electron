import React, { useCallback, useMemo, useState } from 'react'
import type { HydratedSuggestion } from '../../../../shared/liveSuggestions/types'
import { useLiveSuggestionStore } from '../../stores/liveSuggestionStore'
import { useKeyboardScope } from '../../keyboard/useKeyboardScope'
import { Button } from '../ui'

export interface SuggestionCardStripProps {
  onAccept: (card: HydratedSuggestion) => void
}

export const SuggestionCardStrip: React.FC<SuggestionCardStripProps> = ({ onAccept }) => {
  const cards = useLiveSuggestionStore((s) => s.cards)
  const recentCards = useLiveSuggestionStore((s) => s.recentCards)
  const setFrozenRefId = useLiveSuggestionStore((s) => s.setFrozenRefId)
  const recallRecent = useLiveSuggestionStore((s) => s.recallRecent)
  const [focusedIndex, setFocusedIndex] = useState(0)
  const [recentOpen, setRecentOpen] = useState(false)

  const clampedIndex = cards.length === 0 ? 0 : Math.min(focusedIndex, cards.length - 1)

  const handlers = useMemo(
    () => ({
      ArrowDown: () => {
        if (cards.length === 0) return true
        setFocusedIndex((i) => Math.min(cards.length - 1, i + 1))
        return true
      },
      ArrowUp: () => {
        if (cards.length === 0) return true
        setFocusedIndex((i) => Math.max(0, i - 1))
        return true
      },
      Enter: () => {
        const card = cards[clampedIndex]
        if (card) onAccept(card)
        return true
      }
    }),
    [cards, clampedIndex, onAccept]
  )

  const scopeProps = useKeyboardScope('suggestion-strip', handlers)

  const handlePointerDown = useCallback(
    (refId: string) => {
      setFrozenRefId(refId)
    },
    [setFrozenRefId]
  )

  const handlePointerUp = useCallback(() => {
    setFrozenRefId(null)
  }, [setFrozenRefId])

  if (cards.length === 0 && recentCards.length === 0) {
    return null
  }

  return (
    <section
      {...scopeProps}
      className="border-border-subtle bg-surface-elevated/80 flex min-h-0 flex-col gap-2 border-t px-3 py-2"
      aria-label="Scripture suggestions"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-muted text-xs font-medium uppercase tracking-wide">Suggestions</span>
        {recentCards.length > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={() => setRecentOpen((open) => !open)}
          >
            Recent ({recentCards.length})
          </Button>
        ) : null}
      </div>

      {recentOpen ? (
        <div className="flex flex-wrap gap-2">
          {recentCards.map((card) => (
            <Button
              key={`recent-${card.canonicalVerseId}`}
              type="button"
              variant="ghost"
              size="sm"
              className="border-border-subtle hover:bg-surface-muted h-auto rounded-md border px-2 py-1 text-left text-xs font-normal"
              onClick={() => {
                recallRecent(card)
                setRecentOpen(false)
              }}
            >
              {card.referenceLabel}
            </Button>
          ))}
        </div>
      ) : null}

      <div className="flex gap-2 overflow-x-auto pb-1">
        {cards.map((card, index) => (
          <Button
            key={card.canonicalVerseId}
            type="button"
            variant="ghost"
            data-testid={`suggestion-card-${card.canonicalVerseId}`}
            className={`border-border-subtle hover:border-primary/60 min-w-[12rem] max-w-[16rem] shrink-0 rounded-lg border p-2 text-left transition-colors h-auto font-normal ${
              index === clampedIndex ? 'ring-primary/50 ring-2' : ''
            }`}
            onPointerDown={() => handlePointerDown(card.canonicalVerseId)}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            onClick={() => onAccept(card)}
          >
            <div className="text-foreground text-sm font-semibold">{card.referenceLabel}</div>
            <p className="text-muted mt-1 line-clamp-3 text-xs">{card.snippet}</p>
            <div className="text-muted mt-2 text-[10px]">
              score {card.score.toFixed(3)}
              {card.dwellRemainingMs > 0
                ? ` · dwell ${Math.ceil(card.dwellRemainingMs / 1000)}s`
                : ''}
            </div>
          </Button>
        ))}
      </div>
    </section>
  )
}
