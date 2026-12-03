import React, { useCallback, useMemo, useRef, useState } from 'react'
import { detectMentionedTranslation } from '../../../../shared/liveSuggestions/translationMentions'
import type { HydratedSuggestion } from '../../../../shared/liveSuggestions/types'
import { useStabilizedTranscript } from '../../hooks/useStabilizedTranscript'
import { useKeyboardScope } from '../../keyboard/useKeyboardScope'
import { useBibleStore } from '../../stores/bibleStore'
import { useLiveSuggestionStore } from '../../stores/liveSuggestionStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { Button } from '../ui'

export interface SuggestionCardStripProps {
  onAccept: (card: HydratedSuggestion) => void
  onAddToAgenda?: (card: HydratedSuggestion) => void
}

interface CardTranslationPreview {
  translationId: string
  snippet: string
  hydrated: HydratedSuggestion['hydrated']
}

export const SuggestionCardStrip: React.FC<SuggestionCardStripProps> = ({
  onAccept,
  onAddToAgenda
}) => {
  const cards = useLiveSuggestionStore((s) => s.cards)
  const recentCards = useLiveSuggestionStore((s) => s.recentCards)
  const setFrozenRefId = useLiveSuggestionStore((s) => s.setFrozenRefId)
  const recallRecent = useLiveSuggestionStore((s) => s.recallRecent)
  const installedBibles = useBibleStore((s) => s.installedBibles)
  const primaryTranslationId = useSettingsStore((s) => s.primaryTranslationId)
  const secondaryTranslationId = useSettingsStore((s) => s.secondaryTranslationId)
  const transcriptSnapshot = useStabilizedTranscript()
  const [focusedIndex, setFocusedIndex] = useState(0)
  const [recentOpen, setRecentOpen] = useState(false)
  const [previewsByRef, setPreviewsByRef] = useState<Record<string, CardTranslationPreview>>({})
  const requestSeqRef = useRef<Record<string, number>>({})

  const clampedIndex = cards.length === 0 ? 0 : Math.min(focusedIndex, cards.length - 1)

  const translationPills = useMemo(() => {
    const mentioned = detectMentionedTranslation(
      `${transcriptSnapshot.display.committedText} ${transcriptSnapshot.display.provisionalTail}`
    )
    const pills: Array<{ id: string; label: string; isMentioned: boolean }> = []
    const seen = new Set<string>()
    const addBible = (id: string | null | undefined, isMentioned = false): void => {
      if (!id || seen.has(id)) return
      const found = installedBibles.find(
        (b) => b.id.toUpperCase() === id.toUpperCase() || b.name.toUpperCase() === id.toUpperCase()
      )
      const resolvedId = found?.id ?? id
      if (seen.has(resolvedId)) return
      seen.add(resolvedId)
      pills.push({
        id: resolvedId,
        label: resolvedId.toUpperCase(),
        isMentioned
      })
    }
    addBible(primaryTranslationId, false)
    addBible(secondaryTranslationId, false)
    if (mentioned) {
      const matched = installedBibles.find(
        (b) =>
          b.id.toUpperCase() === mentioned.toUpperCase() ||
          b.name.toUpperCase().includes(mentioned.toUpperCase())
      )
      if (matched) addBible(matched.id, true)
    }
    return pills
  }, [
    installedBibles,
    primaryTranslationId,
    secondaryTranslationId,
    transcriptSnapshot.display.committedText,
    transcriptSnapshot.display.provisionalTail
  ])

  const resolveEffectiveCard = useCallback(
    (card: HydratedSuggestion): HydratedSuggestion => {
      const preview = previewsByRef[card.canonicalVerseId]
      if (!preview) return card
      return {
        ...card,
        snippet: preview.snippet,
        hydrated: preview.hydrated
      }
    },
    [previewsByRef]
  )

  const handleSelectTranslation = useCallback((card: HydratedSuggestion, translationId: string) => {
    const hydrateFn = window.api?.bible?.hydrateCanonicalRefs
    if (!hydrateFn) return
    const nextSeq = (requestSeqRef.current[card.canonicalVerseId] ?? 0) + 1
    requestSeqRef.current[card.canonicalVerseId] = nextSeq
    void hydrateFn(translationId, [
      {
        canonicalVerseId: card.canonicalVerseId,
        spanEndVerseId: card.spanEndVerseId,
        score: card.score,
        sources: ['reference']
      }
    ])
      .then((res) => {
        if (requestSeqRef.current[card.canonicalVerseId] !== nextSeq) return
        const ref = res.success && res.data?.[0] ? res.data[0] : null
        if (!ref) return
        setPreviewsByRef((prev) => ({
          ...prev,
          [card.canonicalVerseId]: {
            translationId,
            snippet: ref.text.slice(0, 160),
            hydrated: ref
          }
        }))
      })
      .catch(() => {
        // Keep current preview on transient IPC failure
      })
  }, [])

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
        if (card) onAccept(resolveEffectiveCard(card))
        return true
      }
    }),
    [cards, clampedIndex, onAccept, resolveEffectiveCard]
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
      className="border-border-subtle bg-background-elevated flex min-h-0 flex-col gap-2 border-t px-3 py-2"
      aria-label="Scripture suggestions"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-text-secondary text-xs font-semibold uppercase tracking-wide">
          Suggestions
        </span>
        {recentCards.length > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-text-secondary hover:text-text-primary"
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
              className="border-border-subtle text-text-primary hover:bg-background-secondary h-auto rounded-md border px-2 py-1 text-left text-xs font-normal"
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
        {cards.map((card, index) => {
          const effectiveCard = resolveEffectiveCard(card)
          const activeTranslationId =
            previewsByRef[card.canonicalVerseId]?.translationId ?? primaryTranslationId
          return (
            <div
              key={card.canonicalVerseId}
              role="button"
              tabIndex={0}
              data-testid={`suggestion-card-${card.canonicalVerseId}`}
              className={`border-border-subtle hover:border-primary/60 min-w-[12rem] max-w-[16rem] shrink-0 cursor-pointer rounded-lg border p-2 text-left transition-colors ${
                index === clampedIndex ? 'ring-primary/50 ring-2' : ''
              }`}
              onPointerDown={() => handlePointerDown(card.canonicalVerseId)}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              onClick={() => onAccept(effectiveCard)}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  onAccept(effectiveCard)
                }
              }}
            >
              <div className="flex items-center justify-between gap-1">
                <div className="flex min-w-0 items-center gap-1.5">
                  <div className="text-text-primary truncate text-sm font-semibold">
                    {card.referenceLabel}
                  </div>
                  {card.memoryHint ? (
                    <span
                      data-testid="suggestion-memory-badge"
                      className="border-primary/40 bg-primary/10 text-primary shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium"
                    >
                      Memory Suggestion
                    </span>
                  ) : null}
                </div>
                {onAddToAgenda ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    data-testid={`suggestion-add-agenda-${card.canonicalVerseId}`}
                    className="h-5 px-1.5 text-[10px] font-medium"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.stopPropagation()
                      }
                    }}
                    onClick={(e) => {
                      e.stopPropagation()
                      onAddToAgenda(effectiveCard)
                    }}
                  >
                    + Agenda
                  </Button>
                ) : null}
              </div>
              {card.memoryHint ? (
                <p
                  className="text-text-muted mt-0.5 truncate text-[10px]"
                  data-testid="suggestion-memory-speaker"
                >
                  Often used by {card.memoryHint.speakerLabel}
                  {card.memoryHint.phaseLabel ? ` · ${card.memoryHint.phaseLabel}` : ''}
                </p>
              ) : null}
              <p className="text-text-secondary mt-1 line-clamp-3 text-xs">
                {effectiveCard.snippet}
              </p>
              {translationPills.length > 0 ? (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {translationPills.map((pill) => {
                    const isActive = pill.id === activeTranslationId
                    return (
                      <Button
                        key={`${card.canonicalVerseId}-${pill.id}`}
                        type="button"
                        variant={isActive ? 'secondary' : 'ghost'}
                        size="sm"
                        data-testid={`suggestion-pill-${card.canonicalVerseId}-${pill.label}`}
                        className={`h-5 px-1.5 text-[10px] font-medium ${
                          pill.isMentioned && !isActive ? 'border-primary/50 border' : ''
                        }`}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.stopPropagation()
                          }
                        }}
                        onClick={(e) => {
                          e.stopPropagation()
                          handleSelectTranslation(card, pill.id)
                        }}
                      >
                        {pill.label}
                      </Button>
                    )
                  })}
                </div>
              ) : null}
              <div className="text-text-muted mt-1.5 text-[10px]">
                score {card.score.toFixed(3)}
                {card.dwellRemainingMs > 0
                  ? ` · dwell ${Math.ceil(card.dwellRemainingMs / 1000)}s`
                  : ''}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
