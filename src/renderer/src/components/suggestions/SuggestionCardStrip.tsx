import { createPortal } from 'react-dom'
import { Check, ClockCounterClockwise, PushPin } from '@phosphor-icons/react'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { canTakeSuggestionLive } from '../../stores/suggestionPresentation'
import type { HydratedSuggestion } from '../../../../shared/liveSuggestions/types'
import { useKeyboardScope } from '../../keyboard/useKeyboardScope'
import { useOutputStore } from '../../stores/outputStore'
import { useBibleStore } from '../../stores/bibleStore'
import { useLiveSuggestionStore } from '../../stores/liveSuggestionStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { Button } from '../ui'

const RECENT_LIMIT = 10

// Leave blackout, freeze and other workspace shortcuts available on every control.
function keepButtonActivationLocal(event: React.KeyboardEvent<HTMLButtonElement>): void {
  if (event.key === 'Enter' || event.key === ' ') event.stopPropagation()
}

export interface SuggestionCardStripProps {
  recentHost?: HTMLElement | null
  mentionedTranslation?: string | null
  onAccept: (card: HydratedSuggestion) => void
  onAddToAgenda?: (card: HydratedSuggestion) => void
}

interface CardTranslationPreview {
  translationId: string
  snippet: string
  hydrated: HydratedSuggestion['hydrated']
}

function passageKey(card: HydratedSuggestion): string {
  return card.canonicalVerseId + '..' + (card.spanEndVerseId || card.canonicalVerseId)
}

export const SuggestionCardStrip: React.FC<SuggestionCardStripProps> = ({
  recentHost,
  mentionedTranslation,
  onAccept,
  onAddToAgenda
}) => {
  const mode = useSettingsStore((s) => s.presentationMode)
  const frozen = useOutputStore((s) => s.isFrozen)
  const enabled = useLiveSuggestionStore((s) => s.enabled)
  const lastError = useLiveSuggestionStore((s) => s.lastError)
  const cards = useLiveSuggestionStore((s) => s.cards)
  const recentCards = useLiveSuggestionStore((s) => s.recentCards)
  const frozenRefId = useLiveSuggestionStore((s) => s.frozenRefId)
  const holdWindowMs = useLiveSuggestionStore((s) => s.holdWindowMs)
  const semanticStatus = useLiveSuggestionStore((s) => s.semanticStatus)
  const semanticOutcome = useLiveSuggestionStore((s) => s.diagnostics.semanticOutcome)
  const setFrozenRefId = useLiveSuggestionStore((s) => s.setFrozenRefId)
  const dismissCard = useLiveSuggestionStore((s) => s.dismissCard)
  const recallRecent = useLiveSuggestionStore((s) => s.recallRecent)
  const installedBibles = useBibleStore((s) => s.installedBibles)
  const primaryTranslationId = useSettingsStore((s) => s.primaryTranslationId)
  const secondaryTranslationId = useSettingsStore((s) => s.secondaryTranslationId)
  const diagnosticsEnabled = useSettingsStore((s) => s.liveSuggestionDiagnosticsEnabled === true)
  const [focusedId, setFocusedId] = useState<string | null>(null)
  const grid = useRef<HTMLDivElement>(null)
  const togglePin = useLiveSuggestionStore((s) => s.togglePin)
  const [shownOnly, setShownOnly] = useState(false)
  const pins = recentCards.filter((c) => c.pinned)
  const pinButton = (card: HydratedSuggestion): React.ReactElement => {
    const pinned = pins.some((c) => c.canonicalVerseId === card.canonicalVerseId)
    const full = !pinned && pins.length >= 3
    const label = (pinned ? 'Unpin ' : 'Pin ') + card.referenceLabel
    return (
      <Button
        variant="ghost"
        size="xs"
        type="button"
        className="p-1 disabled:opacity-40"
        aria-label={label}
        aria-pressed={pinned}
        title={full ? 'Unpin a passage first' : label}
        disabled={full}
        onKeyDown={keepButtonActivationLocal}
        onClick={(e) => {
          e.stopPropagation()
          togglePin(card)
        }}
      >
        <PushPin weight={pinned ? 'fill' : 'regular'} size={14} />
      </Button>
    )
  }
  const [recentOpen, setRecentOpen] = useState(false)
  const [previewsByRef, setPreviewsByRef] = useState<Record<string, CardTranslationPreview>>({})
  const requestSeqRef = useRef<Record<string, number>>({})
  const nextRequest = useRef(0)
  useEffect(() => {
    const visible = new Set(cards.map(passageKey))
    for (const key of Object.keys(requestSeqRef.current)) {
      if (!visible.has(key)) delete requestSeqRef.current[key]
    }
  }, [cards])

  const clampedIndex = Math.max(
    0,
    cards.findIndex((card) => card.canonicalVerseId === focusedId)
  )

  const translationPills = useMemo(() => {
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
    if (mentionedTranslation) {
      const matched = installedBibles.find(
        (b) =>
          b.id.toUpperCase() === mentionedTranslation.toUpperCase() ||
          b.name.toUpperCase().includes(mentionedTranslation.toUpperCase())
      )
      if (matched) addBible(matched.id, true)
    }
    return pills
  }, [installedBibles, primaryTranslationId, secondaryTranslationId, mentionedTranslation])

  const resolveEffectiveCard = useCallback(
    (card: HydratedSuggestion): HydratedSuggestion => {
      const preview = previewsByRef[passageKey(card)]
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
    const nextSeq = ++nextRequest.current
    requestSeqRef.current[passageKey(card)] = nextSeq
    void hydrateFn(translationId, [
      {
        canonicalVerseId: card.canonicalVerseId,
        spanEndVerseId: card.spanEndVerseId,
        score: card.score,
        sources: ['reference']
      }
    ])
      .then((res) => {
        if (requestSeqRef.current[passageKey(card)] !== nextSeq) return
        const ref = res.success && res.data?.[0] ? res.data[0] : null
        if (!ref) return
        const visible = new Set(useLiveSuggestionStore.getState().cards.map(passageKey))
        if (!visible.has(passageKey(card))) return
        setPreviewsByRef((prev) => ({
          ...Object.fromEntries(Object.entries(prev).filter(([key]) => visible.has(key))),
          [passageKey(card)]: {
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

  const handlers = useMemo(() => {
    const focusCard = (index: number): boolean => {
      const row = grid.current?.querySelectorAll<HTMLElement>('[data-card-state]')[index]
      row?.focus({ preventScroll: true })
      row?.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' })
      return true
    }
    return {
      ArrowDown: () => focusCard(Math.min(cards.length - 1, clampedIndex + 1)),
      ArrowUp: () => focusCard(Math.max(0, clampedIndex - 1)),
      // Only a focused card can accept. Enter on the strip reveals the selection.
      Enter: () => focusCard(clampedIndex)
    }
  }, [cards.length, clampedIndex])

  const scopeProps = useKeyboardScope('suggestion-strip', handlers)

  const hoveredRefId = useRef<string | null>(null)

  useEffect(() => {
    if (
      hoveredRefId.current &&
      !cards.some((card) => card.canonicalVerseId === hoveredRefId.current)
    ) {
      hoveredRefId.current = null
    }
  }, [cards])

  useEffect(() => {
    return () => {
      if (
        hoveredRefId.current &&
        useLiveSuggestionStore.getState().frozenRefId === hoveredRefId.current
      ) {
        setFrozenRefId(null)
      }
      hoveredRefId.current = null
    }
  }, [setFrozenRefId])

  const handlePointerEnter = useCallback(
    (refId: string) => {
      hoveredRefId.current = refId
      setFrozenRefId(refId)
    },
    [setFrozenRefId]
  )

  const handlePointerDown = useCallback(
    (refId: string) => {
      setFrozenRefId(refId)
    },
    [setFrozenRefId]
  )

  const handlePointerUp = useCallback(
    (refId: string) => {
      if (hoveredRefId.current === refId) return
      setFrozenRefId(null)
    },
    [setFrozenRefId]
  )

  const handlePointerLeave = useCallback(
    (refId: string) => {
      const wasHovered = hoveredRefId.current === refId
      if (wasHovered) hoveredRefId.current = null
      if (wasHovered || useLiveSuggestionStore.getState().frozenRefId === refId) {
        setFrozenRefId(null)
      }
    },
    [setFrozenRefId]
  )

  const effectiveSemanticState =
    semanticStatus && semanticStatus !== 'ready'
      ? semanticStatus
      : semanticStatus !== 'ready' &&
          (semanticOutcome === 'unavailable' ||
            semanticOutcome === 'building' ||
            semanticOutcome === 'incompatible' ||
            semanticOutcome === 'corrupt' ||
            semanticOutcome === 'failed')
        ? semanticOutcome
        : null
  const semanticCue =
    enabled && effectiveSemanticState
      ? effectiveSemanticState === 'building'
        ? 'Preparing semantic search…'
        : 'Semantic search unavailable — loose quotes disabled'
      : null

  if (cards.length === 0 && recentCards.length === 0 && !semanticCue) {
    return null
  }

  const recentTrigger = (
    <Button
      type="button"
      variant="ghost"
      size="xs"
      aria-label={`Recent (${Math.min(RECENT_LIMIT, recentCards.length)})`}
      title="Recent scripture suggestions"
      aria-expanded={recentOpen}
      onKeyDown={keepButtonActivationLocal}
      onClick={() => setRecentOpen((open) => !open)}
    >
      <ClockCounterClockwise size={14} aria-hidden />
      <span className="transcript-action-label">
        Recent ({Math.min(RECENT_LIMIT, recentCards.length)})
      </span>
    </Button>
  )
  return (
    <section
      {...scopeProps}
      className="suggestion-strip border-border-subtle bg-background-elevated flex min-h-0 flex-col gap-1.5 border-t px-2 py-2 overflow-y-auto"
      aria-label="Scripture suggestions"
    >
      <div className="flex shrink-0 items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2">
          {cards.some((card) => canTakeSuggestionLive(card, mode, frozen)) && (
            <span className="text-xs font-semibold text-status-danger">
              {cards.some((card) => card.chapterOnly)
                ? 'Verses go live. Chapters open in Preview.'
                : 'Select a verse to go live'}
            </span>
          )}
          {lastError ? (
            <span role="status" className="text-xs text-status-danger">
              {lastError}
            </span>
          ) : semanticCue ? (
            <span
              data-testid="suggestion-semantic-status-cue"
              title={semanticCue}
              className="text-text-secondary truncate text-[11px]"
            >
              {semanticCue}
            </span>
          ) : null}
        </div>
        {recentCards.length > 0
          ? recentHost
            ? createPortal(recentTrigger, recentHost)
            : recentTrigger
          : null}
      </div>

      {(recentOpen || pins.length > 0) && (
        <div
          data-testid="recent-passages"
          className="flex min-w-0 shrink-0 items-center gap-1 overflow-x-auto whitespace-nowrap text-xs"
        >
          {recentOpen && (
            <div className="flex shrink-0 gap-1">
              {['All', 'Shown'].map((name, i) => (
                <Button
                  variant="ghost"
                  size="xs"
                  type="button"
                  key={name}
                  aria-pressed={shownOnly === Boolean(i)}
                  className="rounded px-2 py-1 aria-pressed:bg-action-primary/20"
                  onKeyDown={keepButtonActivationLocal}
                  onClick={() => setShownOnly(Boolean(i))}
                >
                  {name}
                </Button>
              ))}
            </div>
          )}

          {(recentOpen
            ? recentCards
                .filter((c) => !shownOnly || c.presentedAtMs != null)
                .slice(0, RECENT_LIMIT)
            : pins
          ).map((card) => (
            <div
              key={card.canonicalVerseId}
              className={`flex shrink-0 items-center rounded border ${card.presentedAtMs != null ? 'border-action-primary' : 'border-border-subtle'}`}
            >
              <Button
                variant="ghost"
                size="xs"
                type="button"
                className="px-2 py-1"
                onKeyDown={keepButtonActivationLocal}
                onClick={() => {
                  recallRecent(card)
                  setRecentOpen(false)
                }}
              >
                {card.referenceLabel}
                {card.presentedAtMs != null && (
                  <Check
                    size={14}
                    weight="bold"
                    className="text-action-primary"
                    role="img"
                    aria-label="Shown"
                  />
                )}
              </Button>
              {pinButton(card)}
            </div>
          ))}
          {recentOpen && shownOnly && !recentCards.some((c) => c.presentedAtMs != null) && (
            <span className="text-xs">No passages shown yet</span>
          )}
        </div>
      )}

      {cards.length > 0 ? (
        <div ref={grid} className="suggestion-grid grid shrink-0 grid-cols-3 gap-1 p-0.5">
          {cards.map((card, index) => {
            const effectiveCard = resolveEffectiveCard(card)
            const sendsLive = canTakeSuggestionLive(card, mode, frozen)
            const activeTranslationId =
              previewsByRef[passageKey(card)]?.translationId ?? primaryTranslationId
            const isPast = card.cardState === 'past'
            const isAlternative = !isPast && card.groupRole === 'alternative'
            const showGroupEyebrow =
              isAlternative &&
              (index === 0 ||
                cards[index - 1]?.groupRole !== 'alternative' ||
                cards[index - 1]?.cardState === 'past')
            const cardSizeAndToneClass = isPast
              ? 'h-[7rem] w-[12.25rem] border-2 border-dashed border-border-strong opacity-55 hover:opacity-95'
              : isAlternative
                ? 'h-[7rem] w-[12.25rem] border border-border-subtle'
                : 'h-[8.5rem] w-[15rem] border border-border-subtle'
            return (
              // A later explicit verse 1 must not turn a pointer-down on a
              // chapter preview into a Live click on the same DOM node.
              <div
                key={card.canonicalVerseId + (card.chapterOnly ? ':chapter' : '')}
                className="flex min-w-0 flex-col gap-1"
              >
                {showGroupEyebrow ? (
                  <span
                    data-testid="suggestion-group-divider"
                    className="text-text-muted px-0.5 text-[10px] font-medium whitespace-nowrap"
                  >
                    Also possible
                  </span>
                ) : null}
                <div
                  role="button"
                  aria-label={
                    card.chapterOnly
                      ? `Open chapter and preview ${card.referenceLabel}`
                      : `${sendsLive ? 'Go live with' : 'Preview'} ${card.referenceLabel}`
                  }
                  title={
                    card.chapterOnly
                      ? 'Open the chapter and preview verse 1 without changing Live'
                      : sendsLive
                        ? 'Send this passage directly to Live'
                        : 'Preview this passage'
                  }
                  onFocus={() => setFocusedId(card.canonicalVerseId)}
                  tabIndex={0}
                  data-testid={`suggestion-card-${card.canonicalVerseId}`}
                  data-held={card.heldUntilMs != null ? 'true' : undefined}
                  data-card-state={isPast ? 'past' : 'current'}
                  data-group-role={card.groupRole ?? 'leader'}
                  data-group-id={card.groupId ?? undefined}
                  className={`hover:border-action-primary/60 focus-visible:outline-action-primary relative flex shrink-0 cursor-pointer flex-col justify-between overflow-hidden rounded-lg p-2 text-left transition-colors ${cardSizeAndToneClass} ${
                    index === clampedIndex
                      ? 'ring-action-primary/60 ring-2 ring-inset bg-action-primary/5'
                      : ''
                  }`}
                  onPointerEnter={() => handlePointerEnter(card.canonicalVerseId)}
                  onPointerDown={() => handlePointerDown(card.canonicalVerseId)}
                  onPointerUp={() => handlePointerUp(card.canonicalVerseId)}
                  onPointerLeave={() => handlePointerLeave(card.canonicalVerseId)}
                  onPointerCancel={() => handlePointerLeave(card.canonicalVerseId)}
                  onClick={() => onAccept(effectiveCard)}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      e.stopPropagation()
                      if (e.repeat) return
                      const strip = e.currentTarget
                        .closest('.suggestion-strip')
                        ?.getBoundingClientRect()
                      const label = e.currentTarget
                        .querySelector('[data-reference]')
                        ?.getBoundingClientRect()
                      if (
                        strip &&
                        label &&
                        (label.top < strip.top || label.bottom > strip.bottom)
                      ) {
                        e.currentTarget.scrollIntoView({ block: 'start', behavior: 'instant' })
                        return
                      }
                      onAccept(effectiveCard)
                    }
                  }}
                >
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <div
                        data-reference=""
                        className="text-text-primary break-words text-sm font-semibold"
                      >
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
                    <div className="flex shrink-0 items-center gap-0.5">
                      {pinButton(effectiveCard)}
                      {onAddToAgenda ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          data-testid={`suggestion-add-agenda-${card.canonicalVerseId}`}
                          className="h-5 px-1.5 text-[10px] font-medium"
                          onKeyDown={keepButtonActivationLocal}
                          onClick={(e) => {
                            e.stopPropagation()
                            onAddToAgenda(effectiveCard)
                          }}
                        >
                          + Agenda
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Dismiss ${card.referenceLabel}`}
                        data-testid={`suggestion-dismiss-${card.canonicalVerseId}`}
                        className="text-text-muted hover:text-text-primary h-5 px-1 text-xs leading-none"
                        onKeyDown={keepButtonActivationLocal}
                        onClick={(e) => {
                          e.stopPropagation()
                          dismissCard(card.canonicalVerseId)
                        }}
                      >
                        ×
                      </Button>
                    </div>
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
                  <p
                    className={`text-text-secondary mt-1 line-clamp-3 ${
                      isPast || isAlternative ? 'text-[11px]' : 'text-xs'
                    }`}
                  >
                    {card.chapterOnly && <strong>Chapter preview · </strong>}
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
                            onKeyDown={keepButtonActivationLocal}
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
                  {diagnosticsEnabled ? (
                    <div
                      data-testid={`suggestion-score-${card.canonicalVerseId}`}
                      className="text-text-muted mt-1.5 text-[10px]"
                    >
                      score {card.score.toFixed(3)}
                    </div>
                  ) : null}
                  {card.heldUntilMs != null ? (
                    <div
                      key={`${card.canonicalVerseId}-${card.heldUntilMs}`}
                      aria-hidden="true"
                      data-testid={`suggestion-hold-bar-${card.canonicalVerseId}`}
                      className="bg-primary pointer-events-none absolute inset-x-0 bottom-0 h-1 origin-left"
                      style={{
                        animation: `versai-hold-drain ${holdWindowMs}ms linear forwards, versai-hold-urgent ${holdWindowMs}ms linear forwards`,
                        animationPlayState:
                          frozenRefId === card.canonicalVerseId ? 'paused' : 'running'
                      }}
                    />
                  ) : null}
                </div>
              </div>
            )
          })}
        </div>
      ) : null}
    </section>
  )
}
