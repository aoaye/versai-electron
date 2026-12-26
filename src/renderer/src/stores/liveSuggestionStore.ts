import { canTakeSuggestionLive } from './suggestionPresentation'
import { useOutputStore } from './outputStore'
import { loadAgendaPassage, passageSegments } from '../agenda/loadAgendaPassage'
import { parseCanonicalVerseId } from '../../../shared/retrieval/canonicalRef'
import { create } from 'zustand'
import {
  computePromotionScore,
  selectSuggestionGroup
} from '../../../shared/liveSuggestions/promotionScore'
import { SuggestionTracker } from '../../../shared/liveSuggestions/suggestionTracker'
import { UtteranceAssembler } from '../../../shared/liveSuggestions/utteranceAssembler'
import type { RetrievalCandidate, RetrievalFusionDebug } from '../../../shared/retrieval/fusion'
import type {
  HydratedSuggestion,
  LiveAudioDiagnostics,
  LiveSuggestionDiagnosticsSnapshot,
  LiveTranscriptionDiagnostics,
  LiveVadDiagnostics,
  SearchTrigger,
  SpeakerMemorySuggestionEvent
} from '../../../shared/liveSuggestions/types'
import {
  mapInstallPhaseToReadiness,
  outcomeOmitsSemantic,
  type SemanticOutcome,
  type SemanticReadiness
} from '../../../shared/retrieval/semanticReadiness'
import type { StabilizedTranscriptSnapshot } from '../../../shared/transcriptStabilization'
import type { HydratedCanonicalRef, ProjectSlide, ScriptureSelection } from '../../../shared/types'
import { parseReference } from '../../../shared/scriptureReference'
import { verseBoundsFromList } from '../utils/scriptureSlides'
import { buildAlignedAndFittedScriptureSlides } from '../hooks/useAlignedScriptureSlides'
import { formatTranslationLabel } from '../../../shared/translationSelection'
import { resolveSearchTranslationIds } from '../../../shared/retrieval/searchCorpus'
import { useBibleStore } from './bibleStore'
import { useMediaStore } from './mediaStore'
import { usePresentationStore } from './presentationStore'
import { useSettingsStore } from './settingsStore'

const assembler = new UtteranceAssembler()
const tracker = new SuggestionTracker()

export const CHAPTER_ONLY_DEBOUNCE_MS = 3000
interface PendingChapter {
  candidate: RetrievalCandidate
  deadline: number
  translationId: string
  timer?: ReturnType<typeof setTimeout>
}

let chapter: PendingChapter | undefined
function invalidateSearch(keepDeadline = false): number {
  if (chapter?.timer != null) clearTimeout(chapter.timer)
  if (!keepDeadline) chapter = undefined
  return ++searchGeneration
}

let searchGeneration = 0
let semanticStatusGeneration = 0
let semanticProgressUnsub: (() => void) | null = null

function clearSemanticProgressListener(): void {
  if (semanticProgressUnsub) {
    semanticProgressUnsub()
    semanticProgressUnsub = null
  }
}
let answeredPartial: { origin: number; query: string; atMs: number } | null = null
function comparableQuery(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[.!?]+$/u, '')
    .replace(/\s+/gu, ' ')
}
let precedingPassage: { id: string; atMs: number } | null = null
const MAX_TRIGGER_HISTORY = 20

function formatRefLabel(ref: HydratedCanonicalRef): string {
  if (ref.endChapter && ref.endChapter !== ref.chapter) {
    return `${ref.bookName} ${ref.chapter}:${ref.verseStart}–${ref.endChapter}:${ref.verseEnd}`
  }
  if (ref.verseStart === ref.verseEnd) return `${ref.bookName} ${ref.chapter}:${ref.verseStart}`
  return `${ref.bookName} ${ref.chapter}:${ref.verseStart}-${ref.verseEnd}`
}

function mergeSubQueryCandidates(
  existing: RetrievalCandidate,
  incoming: RetrievalCandidate,
  rrfK?: number
): RetrievalCandidate {
  const existingScore = computePromotionScore(existing, { rrfK }).value
  const incomingScore = computePromotionScore(incoming, { rrfK }).value
  if (incomingScore !== existingScore) {
    return incomingScore > existingScore ? incoming : existing
  }
  const existingHasRef = existing.sources.includes('reference')
  const incomingHasRef = incoming.sources.includes('reference')
  if (incomingHasRef !== existingHasRef) {
    return incomingHasRef ? incoming : existing
  }
  return incoming.score > existing.score ? incoming : existing
}

interface LiveSearchResult {
  hydratedCards: HydratedSuggestion[]
  error: string | null
  referenceResolvedIds: ReadonlySet<string>
  diagnosticsPatch: Partial<LiveSuggestionDiagnosticsSnapshot>
}
async function runLiveSearch(
  trigger: SearchTrigger,
  generation: number,
  publish: (result: LiveSearchResult) => void
): Promise<LiveSearchResult | null> {
  const settings = useSettingsStore.getState()
  const translationId = settings.primaryTranslationId
  const referenceResolvedIds = new Set<string>()
  if (!translationId) {
    return { hydratedCards: [], error: null, referenceResolvedIds, diagnosticsPatch: {} }
  }

  const installedIds = useBibleStore.getState().installedBibles.map((t) => t.id)
  const searchTranslationIds = resolveSearchTranslationIds({
    mode: settings.searchCorpusMode ?? 'automatic',
    displayTranslationId: translationId,
    selectedIds: settings.searchTranslationIds,
    installedIds: installedIds.length > 0 ? installedIds : null
  })

  const queries = trigger.subQueries?.length ? trigger.subQueries : [trigger.queryText]
  const mergedById = new Map<string, RetrievalCandidate>()
  const mergedOrder: string[] = []
  const inferred = new Set<string>()
  const explicit = new Set<string>()
  let lastReference: string | undefined
  let succeededCount = 0
  let lastErrorMessage: string | null = null
  let lastFusion: RetrievalFusionDebug | null = null
  let combinedPartialSemantic = false
  let combinedOutcome: SemanticOutcome | undefined

  for (const queryText of queries) {
    if (generation !== searchGeneration) {
      return { hydratedCards: [], error: null, referenceResolvedIds, diagnosticsPatch: {} }
    }
    const res = await window.api.retrieval.search(queryText, {
      searchTranslationIds,
      translationIds: searchTranslationIds,
      displayTranslationId: translationId,
      surface: 'live',
      ...(precedingPassage &&
      trigger.atMs - precedingPassage.atMs < 8_000 &&
      (trigger.window.precedingSpeechGapMs ?? 0) < 1_000 &&
      trigger.window.truncationReason !== 'revision_reset'
        ? { nearbyVerse: precedingPassage.id }
        : {}),
      includeFusionDebug: settings.liveSuggestionDiagnosticsEnabled === true
    })
    if (generation !== searchGeneration) {
      return { hydratedCards: [], error: null, referenceResolvedIds, diagnosticsPatch: {} }
    }
    if (!res || !res.success || !res.data) {
      lastErrorMessage = res?.error?.message ?? 'Live search failed.'
      continue
    }

    const fallbacks = res.data.chapterFallbackIds ?? []
    if (!Array.isArray(fallbacks) || !fallbacks.every((id) => typeof id === 'string')) {
      lastErrorMessage = 'Invalid chapter information.'
      continue
    }
    const fallbackIds = new Set(fallbacks)
    succeededCount += 1
    if (res.data.fusionDebug) lastFusion = res.data.fusionDebug
    if (res.data.partial.semantic) combinedPartialSemantic = true

    const subOutcome = res.data.partial.semanticOutcome
    if (subOutcome) {
      const isDegraded = outcomeOmitsSemantic(subOutcome)
      const combinedIsDegraded = combinedOutcome ? outcomeOmitsSemantic(combinedOutcome) : false
      if (subOutcome === 'included') {
        combinedOutcome = 'included'
      } else if (isDegraded && combinedOutcome !== 'included') {
        combinedOutcome = subOutcome
      } else if (
        subOutcome === 'reference_resolved' &&
        combinedOutcome !== 'included' &&
        !combinedIsDegraded
      ) {
        combinedOutcome = 'reference_resolved'
      } else if (
        combinedOutcome !== 'included' &&
        combinedOutcome !== 'reference_resolved' &&
        !combinedIsDegraded
      ) {
        combinedOutcome = subOutcome
      }
    }

    for (const candidate of res.data.candidates) {
      if (subOutcome === 'reference_resolved' || candidate.sources.includes('reference')) {
        const id = candidate.canonicalVerseId
        referenceResolvedIds.add(id)
        lastReference = id
        if (fallbackIds.has(id)) inferred.add(id)
        else explicit.add(id)
      }
      const prev = mergedById.get(candidate.canonicalVerseId)
      if (!prev) {
        mergedOrder.push(candidate.canonicalVerseId)
        mergedById.set(candidate.canonicalVerseId, candidate)
      } else {
        mergedById.set(
          candidate.canonicalVerseId,
          mergeSubQueryCandidates(prev, candidate, res.data.fusionDebug?.rrfK)
        )
      }
    }
  }

  if (succeededCount === 0) {
    chapter = undefined
    return {
      hydratedCards: [],
      error: lastErrorMessage ?? 'Live search failed.',
      referenceResolvedIds,
      diagnosticsPatch: {}
    }
  }

  const pending =
    lastReference && inferred.has(lastReference) && !explicit.has(lastReference)
      ? lastReference
      : undefined
  const mergedCandidates = mergedOrder
    .filter((id) => !inferred.has(id) || explicit.has(id))
    .map((id) => mergedById.get(id)!)
    .slice(0, 50)
  // Pause publication during newer IPC. A non-reference update keeps the
  // original deadline, while a new citation replaces the outstanding one.
  if (
    chapter?.translationId !== translationId ||
    (lastReference && chapter?.candidate.canonicalVerseId !== pending)
  )
    chapter = undefined
  if (pending && !chapter) {
    chapter = {
      candidate: mergedById.get(pending)!,
      deadline: trigger.atMs + CHAPTER_ONLY_DEBOUNCE_MS,
      translationId
    }
  }
  if (chapter) {
    const waiting = chapter
    const id = waiting.candidate.canonicalVerseId
    waiting.timer = setTimeout(
      () => {
        if (generation !== searchGeneration || chapter !== waiting) return
        if (useSettingsStore.getState().primaryTranslationId !== translationId) {
          chapter = undefined
          return
        }
        void hydrateCandidates([waiting.candidate], new Set([id]), 'reference_resolved', true)
          .then((result) => {
            if (generation !== searchGeneration || chapter !== waiting) return
            chapter = undefined
            publish(result)
          })
          .catch(() => {
            if (generation !== searchGeneration || chapter !== waiting) return
            chapter = undefined
            publish({
              hydratedCards: [],
              error: 'Could not hydrate live suggestion verses.',
              referenceResolvedIds,
              diagnosticsPatch: {}
            })
          })
      },
      Math.max(0, waiting.deadline - Date.now())
    )
    const idx = mergedCandidates.findIndex((candidate) => candidate.canonicalVerseId === id)
    if (idx !== -1) mergedCandidates.splice(idx, 1)
    if (!mergedCandidates.length) return null
  }
  return hydrateCandidates(mergedCandidates, referenceResolvedIds, combinedOutcome)

  async function hydrateCandidates(
    mergedCandidates: RetrievalCandidate[],
    referenceResolvedIds: ReadonlySet<string>,
    combinedOutcome: SemanticOutcome | undefined,
    chapterOnly = false
  ): Promise<LiveSearchResult> {
    if (!translationId) throw Error('Missing translation')
    const hydrate = await window.api.bible.hydrateCanonicalRefs(
      translationId,
      mergedCandidates.map((candidate) => ({
        canonicalVerseId: candidate.canonicalVerseId,
        spanEndVerseId: candidate.spanEndVerseId,
        score: candidate.score,
        sources: candidate.sources
      }))
    )
    if (generation !== searchGeneration) {
      return { hydratedCards: [], error: null, referenceResolvedIds, diagnosticsPatch: {} }
    }
    if (translationId !== useSettingsStore.getState().primaryTranslationId) {
      return { hydratedCards: [], error: null, referenceResolvedIds, diagnosticsPatch: {} }
    }
    if (!hydrate.success || !hydrate.data) {
      return {
        hydratedCards: [],
        error: 'Could not hydrate live suggestion verses.',
        referenceResolvedIds,
        diagnosticsPatch: {}
      }
    }

    const labels: Record<string, string> = {}
    const snippets: Record<string, string> = {}
    for (const ref of hydrate.data) {
      labels[ref.canonicalVerseId] = formatRefLabel(ref)
      snippets[ref.canonicalVerseId] = ref.text.slice(0, 160)
    }

    const ranked = tracker.ingest({
      candidates: mergedCandidates,
      referenceLabels: labels,
      snippets,
      rrfK: lastFusion?.rrfK,
      queryContext: {
        wordCount: trigger.window.queryWordCount,
        triggerReason: trigger.reason
      }
    })

    const currentCandidateIds = new Set(mergedCandidates.map((c) => c.canonicalVerseId))
    const hydratedCards: HydratedSuggestion[] = ranked
      .filter((card) => currentCandidateIds.has(card.canonicalVerseId))
      .map((card) => {
        const ref = hydrate.data!.find((r) => r.canonicalVerseId === card.canonicalVerseId)
        if (!ref) return null
        return { ...card, hydrated: ref, ...(chapterOnly ? { chapterOnly: true } : {}) }
      })
      .filter((card): card is HydratedSuggestion => card != null)

    const selectedCards =
      trigger.subQueries && trigger.subQueries.length > 1
        ? hydratedCards
        : selectSuggestionGroup(hydratedCards)
    const groupedCards: HydratedSuggestion[] = selectedCards.map((card, index) => ({
      ...card,
      cardState: 'current',
      origin: 'live-detection',
      groupId: trigger.id,
      groupRole: index === 0 ? 'leader' : 'alternative'
    }))

    const first = groupedCards[0]
    precedingPassage =
      first && groupedCards.length === 1 ? { id: first.canonicalVerseId, atMs: trigger.atMs } : null
    return {
      hydratedCards: groupedCards,
      error: null,
      referenceResolvedIds,
      diagnosticsPatch: {
        atMs: Date.now(),
        lastSearchMs: Date.now(),
        lastCandidateCount: mergedCandidates.length,
        retrievalPartialSemantic: combinedPartialSemantic,
        semanticOutcome: combinedOutcome,
        lastFusion,
        lastCandidates: mergedCandidates,
        tracker: tracker.snapshot()
      }
    }
  }
}
export const MAX_VISIBLE_CARDS = 3
const MAX_RECENT_CARDS = 12
export const DEFAULT_SUGGESTION_HOLD_MS = 10_000
const DISMISS_COOLDOWN_MS = 15_000

let holdExpiryTimer: ReturnType<typeof setTimeout> | null = null
const dismissedCooldownUntilByRef = new Map<string, number>()

function clearHoldExpiryTimer(): void {
  if (holdExpiryTimer !== null) {
    clearTimeout(holdExpiryTimer)
    holdExpiryTimer = null
  }
}

function pruneDismissedCooldowns(nowMs: number): void {
  for (const [refId, untilMs] of dismissedCooldownUntilByRef) {
    if (untilMs <= nowMs) dismissedCooldownUntilByRef.delete(refId)
  }
}

function scheduleHoldExpiry(
  cards: readonly HydratedSuggestion[],
  frozenRefId: string | null,
  onExpire: () => void
): void {
  clearHoldExpiryTimer()
  let earliestMs: number | null = null
  for (const card of cards) {
    if (card.memoryHint || card.canonicalVerseId === frozenRefId) continue
    if (card.heldUntilMs == null) continue
    if (earliestMs === null || card.heldUntilMs < earliestMs) {
      earliestMs = card.heldUntilMs
    }
  }
  if (earliestMs === null) return
  const delayMs = Math.max(0, earliestMs - Date.now())
  holdExpiryTimer = setTimeout(() => {
    holdExpiryTimer = null
    onExpire()
  }, delayMs)
}

function prependRecentCards(
  incoming: readonly HydratedSuggestion[],
  existing: readonly HydratedSuggestion[],
  activeIds: ReadonlySet<string>
): HydratedSuggestion[] {
  const rows = new Map<string, HydratedSuggestion>()
  for (const card of [...incoming, ...existing]) {
    const id = card.canonicalVerseId
    const old = rows.get(id)
    if (!old) rows.set(id, card)
    else
      rows.set(id, {
        ...old,
        pinned: old.pinned ?? card.pinned,
        presentedAtMs: old.presentedAtMs ?? card.presentedAtMs
      })
  }
  const all = [...rows.values()]
  return [
    ...all.filter((c) => c.pinned),
    ...all
      .filter((c) => !c.pinned && (!activeIds.has(c.canonicalVerseId) || c.presentedAtMs != null))
      .slice(0, MAX_RECENT_CARDS)
  ]
}

function mergeCardsForSearchResult(
  hydratedCards: HydratedSuggestion[],
  frozenRefId: string | null,
  currentCards: HydratedSuggestion[],
  currentRecent: HydratedSuggestion[],
  nowMs: number,
  holdWindowMs: number
): { cards: HydratedSuggestion[]; recentCards: HydratedSuggestion[] } {
  if (hydratedCards.length === 0) {
    // Keep pointer-frozen cards, proactive memory hints, and cards still within their hold window.
    const retained = currentCards.filter(
      (card) =>
        Boolean(card.memoryHint) ||
        card.canonicalVerseId === frozenRefId ||
        (card.heldUntilMs != null && card.heldUntilMs > nowMs)
    )
    const retainedIds = new Set(retained.map((c) => c.canonicalVerseId))
    const displaced = currentCards.filter((c) => !retainedIds.has(c.canonicalVerseId))
    return {
      cards: retained,
      recentCards: prependRecentCards(displaced, currentRecent, retainedIds)
    }
  }

  const incomingCards: HydratedSuggestion[] = hydratedCards.map((card) => ({
    ...card,
    cardState: 'current',
    heldUntilMs: card.memoryHint ? null : nowMs + holdWindowMs
  }))
  const incomingIds = new Set(incomingCards.map((c) => c.canonicalVerseId))

  const demotedLeaders: HydratedSuggestion[] = []
  const existingPast: HydratedSuggestion[] = []
  const displaced: HydratedSuggestion[] = []

  for (const card of currentCards) {
    if (incomingIds.has(card.canonicalVerseId)) continue
    const isFrozen = card.canonicalVerseId === frozenRefId
    const isHeld = card.heldUntilMs != null && card.heldUntilMs > nowMs
    if (card.cardState === 'past') {
      if (isFrozen || isHeld) {
        existingPast.push(card)
      } else {
        displaced.push(card)
      }
      continue
    }
    if (!card.memoryHint && card.groupRole !== 'alternative' && (isFrozen || isHeld)) {
      demotedLeaders.push({ ...card, cardState: 'past' })
    } else if (isFrozen) {
      demotedLeaders.push({ ...card, cardState: 'past' })
    } else {
      displaced.push(card)
    }
  }

  const combined = [...incomingCards, ...demotedLeaders, ...existingPast]
  while (combined.length > MAX_VISIBLE_CARDS) {
    let evictIdx = -1
    for (let i = combined.length - 1; i >= 0; i -= 1) {
      if (combined[i]!.canonicalVerseId !== frozenRefId) {
        evictIdx = i
        break
      }
    }
    if (evictIdx === -1) break
    const [evicted] = combined.splice(evictIdx, 1)
    if (evicted) displaced.push(evicted)
  }

  const nextIds = new Set(combined.map((c) => c.canonicalVerseId))
  return {
    cards: combined,
    recentCards: prependRecentCards(displaced, currentRecent, nextIds)
  }
}

let promotionGeneration = 0
let pendingPromotionId: string | null = null

export function cancelPendingSuggestion(): void {
  if (pendingPromotionId !== null) {
    promotionGeneration++
    pendingPromotionId = null
  }
}
let sessionGeneration = 0
type CardAction = (title: string, slides: ProjectSlide[], selection: ScriptureSelection) => void

async function resolveAction(
  card: HydratedSuggestion,
  set: (state: Partial<LiveSuggestionState>) => void,
  isCurrent?: () => boolean
): Promise<Awaited<ReturnType<typeof resolveCardSlides>> | false> {
  const session = sessionGeneration
  const before = useSettingsStore.getState()
  const resolved = await resolveCardSlides(card).catch(() => null)
  const after = useSettingsStore.getState()
  if (
    session !== sessionGeneration ||
    before.primaryTranslationId !== after.primaryTranslationId ||
    before.secondaryTranslationId !== after.secondaryTranslationId
  )
    return false
  if (isCurrent?.() === false) return false
  if (!resolved) {
    set({
      lastError: after.primaryTranslationId
        ? 'Could not load the full passage. Check the selected Bible translation.'
        : 'Select a Bible translation first.'
    })
    return false
  }
  set({ lastError: null })
  return resolved
}

async function resolveCardSlides(
  card: HydratedSuggestion
): Promise<{ title: string; slides: ProjectSlide[]; selection: ScriptureSelection } | null> {
  const settings = useSettingsStore.getState()
  const translationId = settings.primaryTranslationId
  if (!translationId || !card.hydrated.bookNumber) return null

  const start = parseCanonicalVerseId(card.canonicalVerseId)
  const end = parseCanonicalVerseId(card.spanEndVerseId || card.canonicalVerseId)
  const ref = card.hydrated
  if (
    !start ||
    !end ||
    start.bookId !== end.bookId ||
    ref.canonicalVerseId !== card.canonicalVerseId ||
    start.chapter !== ref.chapter ||
    start.verse !== ref.verseStart ||
    end.chapter !== (ref.endChapter ?? ref.chapter) ||
    end.verse !== ref.verseEnd
  )
    return null

  const verses = await loadAgendaPassage(translationId, ref)
  if (verses.length === 0) {
    return null
  }

  const installedBibles = useBibleStore.getState().installedBibles
  const activeTranslation = installedBibles.find((b) => b.id === translationId)
  const translationLabel = formatTranslationLabel(
    activeTranslation,
    settings.translationLabelFormat
  )
  const secondaryTranslationId = settings.secondaryTranslationId || undefined
  const secondaryTranslation = secondaryTranslationId
    ? installedBibles.find((b) => b.id === secondaryTranslationId)
    : undefined
  const secondaryTranslationLabel = secondaryTranslation
    ? formatTranslationLabel(secondaryTranslation, settings.translationLabelFormat)
    : undefined

  const bounds = verseBoundsFromList(verses)
  const slides = await buildAlignedAndFittedScriptureSlides({
    verses,
    secondaryTranslationId,
    layout: settings.scriptureVerseLayout,
    translationLabel,
    rangeStart: bounds.rangeStart,
    rangeEnd: bounds.rangeEnd,
    referenceLabel: card.referenceLabel,
    arrangement: settings.scriptureDualArrangement,
    secondaryTranslationLabel,
    displayFit: {
      templates: settings.displayTemplates,
      assignments: settings.displayTemplateAssignments,
      defaultPresentationFont: settings.defaultPresentationFont
    }
  })
  const taggedSlides = slides.map((slide) =>
    slide.scripture
      ? {
          ...slide,
          scripture: {
            ...slide.scripture,
            suggestionId: card.canonicalVerseId,
            triggerSource: 'live_suggestion' as const
          }
        }
      : slide
  )
  if (!taggedSlides.length) return null
  const selection: ScriptureSelection = {
    translationId,
    secondaryTranslationId: secondaryTranslationId ?? null,
    segments: passageSegments(verses, card.hydrated.bookName)
  }
  if (!selection.segments.length) return null
  return { title: `${card.referenceLabel} (${translationLabel})`, slides: taggedSlides, selection }
}

const emptyDiagnostics = (): LiveSuggestionDiagnosticsSnapshot => ({
  schemaVersion: 2,
  atMs: Date.now(),
  lastTrigger: null,
  triggers: [],
  lastSearchMs: null,
  lastCandidateCount: 0,
  tracker: { cards: [], trackerByRef: {} },
  retrievalPartialSemantic: false,
  semanticOutcome: null,
  audio: null,
  vad: null,
  transcription: null,
  lastFusion: null,
  lastCandidates: []
})

export interface LiveSuggestionState {
  enabled: boolean
  cards: HydratedSuggestion[]
  recentCards: HydratedSuggestion[]
  frozenRefId: string | null
  holdWindowMs: number
  semanticStatus: SemanticReadiness | null
  lastError: string | null
  diagnostics: LiveSuggestionDiagnosticsSnapshot
  setEnabled: (enabled: boolean) => void
  ingestSnapshot: (snapshot: StabilizedTranscriptSnapshot) => void
  reset: () => void
  reanchor: () => void
  acceptCard: (
    card: HydratedSuggestion,
    onPreview: CardAction,
    onAddToAgenda?: CardAction,
    isCurrent?: () => boolean
  ) => Promise<boolean>
  addCardToAgenda: (
    card: HydratedSuggestion,
    onAddToAgenda: CardAction,
    isCurrent?: () => boolean
  ) => Promise<boolean>
  dismissCard: (canonicalVerseId: string) => void
  refreshSemanticStatus: () => Promise<void>
  expireHeldCards: (nowMs?: number) => void
  setFrozenRefId: (refId: string | null) => void
  togglePin: (card: HydratedSuggestion) => void
  markPresented: (id: string) => void
  recallRecent: (card: HydratedSuggestion) => void
  injectMemorySuggestion: (event: SpeakerMemorySuggestionEvent) => Promise<boolean>
  exportDiagnosticsJson: () => string
  patchRuntimeDiagnostics: (patch: {
    audio?: LiveAudioDiagnostics | null
    vad?: LiveVadDiagnostics | null
    transcription?: LiveTranscriptionDiagnostics | null
  }) => void
}

export const useLiveSuggestionStore = create<LiveSuggestionState>((set, get) => ({
  enabled: false,
  cards: [],
  recentCards: [],
  frozenRefId: null,
  holdWindowMs: DEFAULT_SUGGESTION_HOLD_MS,
  semanticStatus: null,
  lastError: null,
  diagnostics: emptyDiagnostics(),

  setEnabled: (enabled) => {
    if (!enabled) {
      sessionGeneration++
      precedingPassage = null
      answeredPartial = null
      assembler.reset()
      tracker.reset()
      invalidateSearch()
      semanticStatusGeneration += 1
      clearSemanticProgressListener()
      clearHoldExpiryTimer()
      dismissedCooldownUntilByRef.clear()
      set({
        enabled: false,
        cards: [],
        recentCards: [],
        frozenRefId: null,
        semanticStatus: null,
        lastError: null,
        diagnostics: emptyDiagnostics()
      })
      return
    }
    set({ enabled: true, lastError: null })
    if (
      !semanticProgressUnsub &&
      typeof window.api?.retrieval?.onModelInstallProgress === 'function'
    ) {
      semanticProgressUnsub = window.api.retrieval.onModelInstallProgress((evt) => {
        if (evt.phase === 'active' || evt.phase === 'installed' || evt.phase === 'failed') {
          void get().refreshSemanticStatus()
        }
      })
    }
    void get().refreshSemanticStatus()
  },

  reset: () => {
    sessionGeneration++
    precedingPassage = null
    answeredPartial = null
    assembler.reset()
    tracker.reset()
    invalidateSearch()
    semanticStatusGeneration += 1
    if (!get().enabled) {
      clearSemanticProgressListener()
    }
    clearHoldExpiryTimer()
    dismissedCooldownUntilByRef.clear()
    set({
      cards: [],
      recentCards: [],
      frozenRefId: null,
      semanticStatus: null,
      diagnostics: emptyDiagnostics()
    })
  },

  reanchor: () => {
    precedingPassage = null
    answeredPartial = null
    tracker.reanchor()
    set((state) => ({
      cards: state.cards.map((card) => ({ ...card, score: card.score * 0.35 }))
    }))
  },

  expireHeldCards: (nowMs = Date.now()) => {
    set((state) => {
      const retained: HydratedSuggestion[] = []
      const expired: HydratedSuggestion[] = []
      for (const card of state.cards) {
        if (
          card.memoryHint ||
          card.canonicalVerseId === state.frozenRefId ||
          card.heldUntilMs == null ||
          card.heldUntilMs > nowMs
        ) {
          retained.push(card)
        } else {
          expired.push(card)
        }
      }
      if (expired.length === 0) return state
      const retainedIds = new Set(retained.map((c) => c.canonicalVerseId))
      return {
        cards: retained,
        recentCards: prependRecentCards(expired, state.recentCards, retainedIds)
      }
    })
    const { cards, frozenRefId, expireHeldCards } = get()
    scheduleHoldExpiry(cards, frozenRefId, () => expireHeldCards())
  },

  setFrozenRefId: (frozenRefId) => {
    set({ frozenRefId })
    if (frozenRefId === null) {
      get().expireHeldCards()
    } else {
      scheduleHoldExpiry(get().cards, frozenRefId, () => get().expireHeldCards())
    }
  },

  dismissCard: (canonicalVerseId) => {
    if (pendingPromotionId === canonicalVerseId) cancelPendingSuggestion()
    const nowMs = Date.now()
    pruneDismissedCooldowns(nowMs)
    dismissedCooldownUntilByRef.set(canonicalVerseId, nowMs + DISMISS_COOLDOWN_MS)
    set((state) => ({
      cards: state.cards.filter((c) => c.canonicalVerseId !== canonicalVerseId),
      ...(state.frozenRefId === canonicalVerseId ? { frozenRefId: null } : {})
    }))
    const { cards, frozenRefId, expireHeldCards } = get()
    scheduleHoldExpiry(cards, frozenRefId, () => expireHeldCards())
  },

  refreshSemanticStatus: async () => {
    const getModelStatus = window.api?.retrieval?.getModelStatus
    if (typeof getModelStatus !== 'function') return
    const generation = ++semanticStatusGeneration
    try {
      const res = await getModelStatus()
      if (generation !== semanticStatusGeneration) return
      if (!res?.success || !res.data) {
        set({ semanticStatus: 'unavailable' })
        return
      }
      if (res.data.autoActivating && res.data.activeSemanticCorpusId == null) {
        set({ semanticStatus: 'building' })
        return
      }
      const target =
        res.data.models.find((m) => m.isActive) ?? res.data.models.find((m) => m.isDesired)
      if (!target || (target.isActive && res.data.activeSemanticCorpusId == null)) {
        set({ semanticStatus: 'unavailable' })
        return
      }
      const mapped = mapInstallPhaseToReadiness({
        modelInstalled: Boolean(target.modelInstalled),
        indexReady: Boolean(target.indexReady && res.data.activeSemanticCorpusId != null),
        artifactsInstalled: Array.isArray(target.artifactsInstalled)
          ? target.artifactsInstalled.length > 0
          : false,
        phase: target.phase
      })
      set({ semanticStatus: mapped })
    } catch {
      if (generation !== semanticStatusGeneration) return
      set({ semanticStatus: 'unavailable' })
    }
  },

  togglePin: (card) =>
    set((state) => {
      const same = (c: HydratedSuggestion): boolean => c.canonicalVerseId === card.canonicalVerseId
      const pinned = !state.recentCards.find(same)?.pinned
      if (pinned && state.recentCards.filter((c) => c.pinned).length >= 3) return state
      return {
        cards: state.cards.map((c) => (same(c) ? { ...c, pinned } : c)),
        recentCards: prependRecentCards([{ ...card, pinned }], state.recentCards, new Set())
      }
    }),
  markPresented: (id) =>
    set((state) => {
      const card = [...state.cards, ...state.recentCards].find((c) => c.canonicalVerseId === id)
      if (!card) return state
      const shown = { ...card, presentedAtMs: Date.now() }
      return {
        cards: state.cards.map((c) => (c === card ? shown : c)),
        recentCards: prependRecentCards([shown], state.recentCards, new Set())
      }
    }),
  recallRecent: (card) => {
    const nowMs = Date.now()
    const refreshedCard: HydratedSuggestion = {
      ...card,
      origin: 'manual-recall',
      cardState: 'current',
      groupRole: 'leader',
      heldUntilMs: card.memoryHint ? null : nowMs + get().holdWindowMs
    }
    set((state) => {
      const merged = mergeCardsForSearchResult(
        [refreshedCard],
        state.frozenRefId,
        state.cards.filter((c) => c.canonicalVerseId !== card.canonicalVerseId),
        state.recentCards,
        nowMs,
        state.holdWindowMs
      )
      return { cards: merged.cards, recentCards: merged.recentCards }
    })
    const { cards, frozenRefId, expireHeldCards } = get()
    scheduleHoldExpiry(cards, frozenRefId, () => expireHeldCards())
  },

  injectMemorySuggestion: async (event) => {
    const state = get()
    if (!state.enabled) return false
    // Older speaker profiles used colons instead of canonical dot separators.
    event = {
      ...event,
      canonicalVerseId: event.canonicalVerseId.replaceAll(':', '.'),
      spanEndVerseId: event.spanEndVerseId.replaceAll(':', '.')
    }
    const start = parseCanonicalVerseId(event.canonicalVerseId)
    const end = parseCanonicalVerseId(event.spanEndVerseId)
    if (!start || !end || start.bookId !== end.bookId) return false
    // Older indexes can collapse a list into a continuous range. Never expose
    // such a card to Add, promotion or Recent.
    const segments = parseReference(event.referenceLabel.replace(/[–—]/g, '-'), (bookName) => ({
      bookName,
      bookNumber: 1,
      bookId: start.bookId
    }))
    if (segments && segments.length > 1) return false
    // Do not displace an active direct spoken scripture suggestion.
    if (state.cards.some((c) => !c.memoryHint)) return false

    const translationId = useSettingsStore.getState().primaryTranslationId
    let snippet = `Often used by ${event.speakerLabel}`
    let hydrated: HydratedCanonicalRef | null = null

    const hydrateFn = window.api?.bible?.hydrateCanonicalRefs
    if (hydrateFn && translationId) {
      try {
        const res = await hydrateFn(translationId, [
          {
            canonicalVerseId: event.canonicalVerseId,
            spanEndVerseId: event.spanEndVerseId,
            score: 0.75,
            sources: ['semantic']
          }
        ])
        if (res.success && res.data?.[0]) {
          hydrated = res.data[0]
          if (res.data[0].text) snippet = res.data[0].text
        }
      } catch {
        // Fallback to minimal reference metadata below
      }
    }

    if (!hydrated) {
      const bookName = event.referenceLabel.replace(/\s+\d+.*$/, '') || 'Scripture'
      hydrated = {
        canonicalVerseId: event.canonicalVerseId,
        spanEndVerseId: event.spanEndVerseId,
        // Metadata-only cards have no verified passage. Never substitute Genesis.
        bookNumber: 0,
        bookName,
        bookAbbreviation: bookName.slice(0, 4),
        chapter: start.chapter,
        verseStart: start.verse,
        endChapter: end.chapter,
        verseEnd: end.verse,
        text: snippet,
        score: 0.75,
        sources: ['semantic']
      }
    }

    const latest = get()
    if (!latest.enabled || latest.cards.some((c) => !c.memoryHint)) return false

    const memoryCard: HydratedSuggestion = {
      origin: 'memory-hint',
      canonicalVerseId: event.canonicalVerseId,
      spanEndVerseId: event.spanEndVerseId,
      referenceLabel: hydrated.bookNumber ? formatRefLabel(hydrated) : event.referenceLabel,
      snippet,
      score: 0.75,
      visible: true,
      promotedAtMs: Date.now(),
      dwellRemainingMs: 10_000,
      hydrated,
      memoryHint: {
        speakerLabel: event.speakerLabel,
        phaseLabel: event.phaseLabel ?? null,
        priorServiceCount: event.priorServiceCount,
        similarity: event.similarity
      }
    }

    set({
      cards: [
        memoryCard,
        ...latest.cards.filter((c) => c.canonicalVerseId !== memoryCard.canonicalVerseId)
      ]
    })
    return true
  },

  ingestSnapshot: (snapshot) => {
    if (!get().enabled) return
    if (!snapshot.retrieval.committedText.trim() && !snapshot.display.provisionalTail.trim()) {
      invalidateSearch()
      assembler.reset()
      answeredPartial = null
      precedingPassage = null
      return
    }
    const trigger = assembler.ingest(snapshot)
    if (!trigger) return

    const key = comparableQuery(trigger.queryText)
    const previousPartial = answeredPartial
    answeredPartial = null
    if (
      previousPartial &&
      !snapshot.display.provisionalTail &&
      snapshot.revision &&
      previousPartial.origin === trigger.window.queryOriginCommittedLength &&
      trigger.atMs - previousPartial.atMs <= 5_000 &&
      previousPartial.query === key
    )
      return
    const triggers = [...get().diagnostics.triggers, trigger].slice(-MAX_TRIGGER_HISTORY)
    set((state) => ({
      diagnostics: {
        ...state.diagnostics,
        atMs: trigger.atMs,
        lastTrigger: trigger,
        triggers
      }
    }))

    const generation = invalidateSearch(trigger.window.truncationReason !== 'revision_reset')
    const publish = (result: LiveSearchResult): void => {
      if (generation !== searchGeneration) return
      if (result.error) {
        set({ lastError: result.error })
        return
      }
      if (
        snapshot.display.provisionalTail &&
        result.diagnosticsPatch.semanticOutcome === 'reference_resolved'
      ) {
        answeredPartial = {
          origin: trigger.window.queryOriginCommittedLength,
          query: key,
          atMs: trigger.atMs
        }
      }
      set((state) => {
        const nowMs = Date.now()
        pruneDismissedCooldowns(nowMs)
        const filteredHydrated = result.hydratedCards.filter((card) => {
          const until = dismissedCooldownUntilByRef.get(card.canonicalVerseId)
          if (!until || until <= nowMs) return true
          return result.referenceResolvedIds.has(card.canonicalVerseId)
        })
        // Direct spoken scripture results immediately supersede proactive memory cards (AI-20).
        const hasDirectHits = filteredHydrated.length > 0
        const baseCards = hasDirectHits ? state.cards.filter((c) => !c.memoryHint) : state.cards
        const frozenNonMemory =
          hasDirectHits &&
          state.cards.some((c) => c.canonicalVerseId === state.frozenRefId && c.memoryHint)
            ? null
            : state.frozenRefId
        const merged = mergeCardsForSearchResult(
          filteredHydrated,
          frozenNonMemory,
          baseCards,
          state.recentCards,
          nowMs,
          state.holdWindowMs
        )
        const outcome = result.diagnosticsPatch.semanticOutcome
        const nextSemanticStatus: SemanticReadiness | undefined =
          outcome === 'included'
            ? 'ready'
            : outcome === 'unavailable' ||
                outcome === 'building' ||
                outcome === 'incompatible' ||
                outcome === 'corrupt' ||
                outcome === 'failed'
              ? outcome
              : undefined
        if (nextSemanticStatus !== undefined) {
          semanticStatusGeneration += 1
        }
        return {
          cards: merged.cards,
          recentCards: merged.recentCards,
          ...(frozenNonMemory !== state.frozenRefId ? { frozenRefId: frozenNonMemory } : {}),
          ...(nextSemanticStatus !== undefined ? { semanticStatus: nextSemanticStatus } : {}),
          lastError: null,
          diagnostics: { ...state.diagnostics, ...result.diagnosticsPatch }
        }
      })
      const { cards, frozenRefId, expireHeldCards } = get()
      scheduleHoldExpiry(cards, frozenRefId, () => expireHeldCards())
    }
    void runLiveSearch(trigger, generation, publish)
      .then((result) => {
        if (result) publish(result)
      })
      .catch(() => {
        if (generation === searchGeneration) {
          invalidateSearch()
          set({ lastError: 'Live search failed.' })
        }
      })
  },

  acceptCard: async (card, onPreview, onAddToAgenda, isCurrent) => {
    const media = useMediaStore.getState()
    const promotion = ++promotionGeneration
    pendingPromotionId = card.canonicalVerseId
    const resolved = await resolveAction(
      card,
      set,
      () => promotion === promotionGeneration && (isCurrent?.() ?? true)
    )
    if (promotion !== promotionGeneration) return false
    pendingPromotionId = null
    const latestMedia = useMediaStore.getState()
    if (
      media.previewBackgroundMedia !== latestMedia.previewBackgroundMedia ||
      media.liveBackgroundMedia !== latestMedia.liveBackgroundMedia
    )
      return false
    if (!resolved) return false
    const isDirectLive = canTakeSuggestionLive(
      card,
      useSettingsStore.getState().presentationMode,
      useOutputStore.getState().isFrozen
    )
    const liveSlideIdBefore = usePresentationStore.getState().liveSlideId
    onPreview(resolved.title, resolved.slides, resolved.selection)
    const liveSlideIdAfter = usePresentationStore.getState().liveSlideId
    if (!isDirectLive && liveSlideIdBefore !== liveSlideIdAfter) {
      set({ lastError: 'Accept must not change the live slide.' })
      return false
    }

    if (useSettingsStore.getState().autoAddLiveSuggestionsToAgenda === true && onAddToAgenda) {
      onAddToAgenda(resolved.title, resolved.slides, resolved.selection)
    }

    invalidateSearch()
    get().reanchor()
    set((state) => {
      if (card.cardState === 'past') {
        const nowMs = Date.now()
        const promoted: HydratedSuggestion = {
          ...card,
          cardState: 'current',
          groupRole: 'leader',
          heldUntilMs: card.memoryHint ? null : nowMs + state.holdWindowMs
        }
        const merged = mergeCardsForSearchResult(
          [promoted],
          state.frozenRefId === card.canonicalVerseId ? null : state.frozenRefId,
          state.cards.filter((c) => c.canonicalVerseId !== card.canonicalVerseId),
          state.recentCards,
          nowMs,
          state.holdWindowMs
        )
        return {
          cards: merged.cards,
          recentCards: merged.recentCards,
          ...(state.frozenRefId === card.canonicalVerseId ? { frozenRefId: null } : {})
        }
      }
      const siblings =
        card.groupId != null
          ? state.cards.filter(
              (c) => c.groupId === card.groupId && c.canonicalVerseId !== card.canonicalVerseId
            )
          : []
      const removedIds = new Set([
        card.canonicalVerseId,
        ...siblings.map((s) => s.canonicalVerseId)
      ])
      const remaining = state.cards.filter((c) => !removedIds.has(c.canonicalVerseId))
      const remainingIds = new Set(remaining.map((c) => c.canonicalVerseId))
      return {
        recentCards: prependRecentCards([card, ...siblings], state.recentCards, remainingIds),
        cards: remaining,
        ...(state.frozenRefId && removedIds.has(state.frozenRefId) ? { frozenRefId: null } : {})
      }
    })
    const { cards, frozenRefId, expireHeldCards } = get()
    scheduleHoldExpiry(cards, frozenRefId, () => expireHeldCards())
    return true
  },

  addCardToAgenda: async (card, onAddToAgenda, isCurrent) => {
    const resolved = await resolveAction(card, set, isCurrent)
    if (!resolved) return false
    onAddToAgenda(resolved.title, resolved.slides, resolved.selection)
    return true
  },

  exportDiagnosticsJson: () => JSON.stringify(get().diagnostics, null, 2),

  patchRuntimeDiagnostics: (patch) => {
    set((state) => ({
      diagnostics: {
        ...state.diagnostics,
        atMs: Date.now(),
        ...(patch.audio !== undefined ? { audio: patch.audio } : {}),
        ...(patch.vad !== undefined ? { vad: patch.vad } : {}),
        ...(patch.transcription !== undefined ? { transcription: patch.transcription } : {})
      }
    }))
  }
}))
