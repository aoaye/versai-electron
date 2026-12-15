import { create } from 'zustand'
import { computePromotionScore } from '../../../shared/liveSuggestions/promotionScore'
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
import type { HydratedCanonicalRef, ProjectSlide } from '../../../shared/types'
import { verseBoundsFromList } from '../utils/scriptureSlides'
import { buildAlignedAndFittedScriptureSlides } from '../hooks/useAlignedScriptureSlides'
import { formatTranslationLabel } from '../../../shared/translationSelection'
import { resolveSearchTranslationIds } from '../../../shared/retrieval/searchCorpus'
import { useBibleStore } from './bibleStore'
import { usePresentationStore } from './presentationStore'
import { useSettingsStore } from './settingsStore'

const assembler = new UtteranceAssembler()
const tracker = new SuggestionTracker()

let searchGeneration = 0
let semanticStatusGeneration = 0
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

async function loadVersesForHydrated(
  translationId: string,
  ref: HydratedCanonicalRef
): Promise<import('../../../shared/types').ScriptureVerseInfo[]> {
  const endChapter = ref.endChapter ?? ref.chapter
  const verses: import('../../../shared/types').ScriptureVerseInfo[] = []
  for (let chapter = ref.chapter; chapter <= endChapter; chapter += 1) {
    const start = chapter === ref.chapter ? ref.verseStart : 1
    const end = chapter === endChapter ? ref.verseEnd : Number.MAX_SAFE_INTEGER
    const res = await window.api.bible.getVersesByRange(
      translationId,
      ref.bookNumber,
      chapter,
      start,
      end
    )
    if (res.success && res.data) {
      verses.push(...res.data)
    }
  }
  return verses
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

async function runLiveSearch(
  trigger: SearchTrigger,
  generation: number
): Promise<{
  hydratedCards: HydratedSuggestion[]
  error: string | null
  referenceResolvedIds: ReadonlySet<string>
  diagnosticsPatch: Partial<LiveSuggestionDiagnosticsSnapshot>
}> {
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
        referenceResolvedIds.add(candidate.canonicalVerseId)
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
    return {
      hydratedCards: [],
      error: lastErrorMessage ?? 'Live search failed.',
      referenceResolvedIds,
      diagnosticsPatch: {}
    }
  }

  const mergedCandidates = mergedOrder.map((id) => mergedById.get(id)!).slice(0, 50)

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
    rrfK: lastFusion?.rrfK
  })

  const currentCandidateIds = new Set(mergedCandidates.map((c) => c.canonicalVerseId))
  const hydratedCards: HydratedSuggestion[] = ranked
    .filter((card) => currentCandidateIds.has(card.canonicalVerseId))
    .map((card) => {
      const ref = hydrate.data!.find((r) => r.canonicalVerseId === card.canonicalVerseId)
      if (!ref) return null
      return { ...card, hydrated: ref }
    })
    .filter((card): card is HydratedSuggestion => card != null)

  const first = hydratedCards[0]
  precedingPassage =
    first && hydratedCards.length === 1 ? { id: first.canonicalVerseId, atMs: trigger.atMs } : null
  return {
    hydratedCards,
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
    hydratedCards = currentCards.filter(
      (card) =>
        Boolean(card.memoryHint) ||
        card.canonicalVerseId === frozenRefId ||
        (card.heldUntilMs != null && card.heldUntilMs > nowMs)
    )
  } else {
    hydratedCards = hydratedCards.map((card) => ({
      ...card,
      heldUntilMs: card.memoryHint ? null : nowMs + holdWindowMs
    }))
  }
  const nextIds = new Set(hydratedCards.map((c) => c.canonicalVerseId))
  let nextCards = hydratedCards
  if (frozenRefId != null && !nextIds.has(frozenRefId)) {
    const frozenCard = currentCards.find((c) => c.canonicalVerseId === frozenRefId)
    if (frozenCard) {
      nextCards = [frozenCard, ...hydratedCards]
      nextIds.add(frozenRefId)
    }
  }
  const displaced = currentCards.filter((c) => !nextIds.has(c.canonicalVerseId))
  const nextRecent = [
    ...displaced,
    ...currentRecent.filter(
      (r) =>
        !nextIds.has(r.canonicalVerseId) &&
        !displaced.some((d) => d.canonicalVerseId === r.canonicalVerseId)
    )
  ].slice(0, MAX_RECENT_CARDS)

  return { cards: nextCards, recentCards: nextRecent }
}

async function resolveCardSlides(
  card: HydratedSuggestion
): Promise<{ title: string; slides: ProjectSlide[] } | null> {
  const settings = useSettingsStore.getState()
  const translationId = settings.primaryTranslationId
  if (!translationId) return null

  const verses = await loadVersesForHydrated(translationId, card.hydrated)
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
          scripture: { ...slide.scripture, triggerSource: 'live_suggestion' as const }
        }
      : slide
  )
  return { title: `${card.referenceLabel} (${translationLabel})`, slides: taggedSlides }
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
    onPreview: (title: string, slides: ProjectSlide[]) => void,
    onAddToAgenda?: (title: string, slides: ProjectSlide[]) => void
  ) => Promise<boolean>
  addCardToAgenda: (
    card: HydratedSuggestion,
    onAddToAgenda: (title: string, slides: ProjectSlide[]) => void
  ) => Promise<boolean>
  dismissCard: (canonicalVerseId: string) => void
  refreshSemanticStatus: () => Promise<void>
  expireHeldCards: (nowMs?: number) => void
  setFrozenRefId: (refId: string | null) => void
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
      precedingPassage = null
      answeredPartial = null
      assembler.reset()
      tracker.reset()
      searchGeneration += 1
      semanticStatusGeneration += 1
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
    void get().refreshSemanticStatus()
  },

  reset: () => {
    precedingPassage = null
    answeredPartial = null
    assembler.reset()
    tracker.reset()
    searchGeneration += 1
    semanticStatusGeneration += 1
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
      const nextRecent = [
        ...expired,
        ...state.recentCards.filter(
          (r) =>
            !retainedIds.has(r.canonicalVerseId) &&
            !expired.some((e) => e.canonicalVerseId === r.canonicalVerseId)
        )
      ].slice(0, MAX_RECENT_CARDS)
      return { cards: retained, recentCards: nextRecent }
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

  recallRecent: (card) => {
    const nowMs = Date.now()
    const refreshedCard = {
      ...card,
      heldUntilMs: card.memoryHint ? null : nowMs + get().holdWindowMs
    }
    set((state) => ({
      cards: [
        refreshedCard,
        ...state.cards.filter((c) => c.canonicalVerseId !== card.canonicalVerseId)
      ],
      recentCards: state.recentCards.filter((c) => c.canonicalVerseId !== card.canonicalVerseId)
    }))
    const { cards, frozenRefId, expireHeldCards } = get()
    scheduleHoldExpiry(cards, frozenRefId, () => expireHeldCards())
  },

  injectMemorySuggestion: async (event) => {
    const state = get()
    if (!state.enabled) return false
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
      const parts = event.canonicalVerseId.split(':')
      const endParts = event.spanEndVerseId.split(':')
      const bookName = event.referenceLabel.replace(/\s+\d+.*$/, '') || 'Scripture'
      hydrated = {
        canonicalVerseId: event.canonicalVerseId,
        spanEndVerseId: event.spanEndVerseId,
        bookNumber: 1,
        bookName,
        bookAbbreviation: bookName.slice(0, 4),
        chapter: Number.parseInt(parts[1] ?? '1', 10) || 1,
        verseStart: Number.parseInt(parts[2] ?? '1', 10) || 1,
        verseEnd: Number.parseInt(endParts[2] ?? parts[2] ?? '1', 10) || 1,
        text: snippet,
        score: 0.75,
        sources: ['semantic']
      }
    }

    const latest = get()
    if (!latest.enabled || latest.cards.some((c) => !c.memoryHint)) return false

    const memoryCard: HydratedSuggestion = {
      canonicalVerseId: event.canonicalVerseId,
      spanEndVerseId: event.spanEndVerseId,
      referenceLabel: event.referenceLabel,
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

    void (async () => {
      const generation = ++searchGeneration
      const result = await runLiveSearch(trigger, generation)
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
    })()
  },

  acceptCard: async (card, onPreview, onAddToAgenda) => {
    const resolved = await resolveCardSlides(card)
    if (!resolved) {
      if (useSettingsStore.getState().primaryTranslationId) {
        set({ lastError: 'Could not load verses for the selected suggestion.' })
      }
      return false
    }

    const isDirectLive = useSettingsStore.getState().presentationMode === 'direct-live'
    const liveSlideIdBefore = usePresentationStore.getState().liveSlideId
    onPreview(resolved.title, resolved.slides)
    const liveSlideIdAfter = usePresentationStore.getState().liveSlideId
    if (!isDirectLive && liveSlideIdBefore !== liveSlideIdAfter) {
      set({ lastError: 'Accept must not change the live slide.' })
      return false
    }

    if (useSettingsStore.getState().autoAddLiveSuggestionsToAgenda === true && onAddToAgenda) {
      onAddToAgenda(resolved.title, resolved.slides)
    }

    searchGeneration += 1
    get().reanchor()
    set((state) => ({
      recentCards: [
        card,
        ...state.recentCards.filter((c) => c.canonicalVerseId !== card.canonicalVerseId)
      ].slice(0, MAX_RECENT_CARDS),
      cards: state.cards.filter((c) => c.canonicalVerseId !== card.canonicalVerseId),
      ...(state.frozenRefId === card.canonicalVerseId ? { frozenRefId: null } : {})
    }))
    const { cards, frozenRefId, expireHeldCards } = get()
    scheduleHoldExpiry(cards, frozenRefId, () => expireHeldCards())
    return true
  },

  addCardToAgenda: async (card, onAddToAgenda) => {
    const resolved = await resolveCardSlides(card)
    if (!resolved) {
      if (useSettingsStore.getState().primaryTranslationId) {
        set({ lastError: 'Could not load verses for the selected suggestion.' })
      }
      return false
    }
    onAddToAgenda(resolved.title, resolved.slides)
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
