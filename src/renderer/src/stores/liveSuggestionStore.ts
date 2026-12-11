import { create } from 'zustand'
import { SuggestionTracker } from '../../../shared/liveSuggestions/suggestionTracker'
import { UtteranceAssembler } from '../../../shared/liveSuggestions/utteranceAssembler'
import type {
  HydratedSuggestion,
  LiveAudioDiagnostics,
  LiveSuggestionDiagnosticsSnapshot,
  LiveTranscriptionDiagnostics,
  LiveVadDiagnostics,
  SearchTrigger,
  SpeakerMemorySuggestionEvent
} from '../../../shared/liveSuggestions/types'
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

async function runLiveSearch(
  trigger: SearchTrigger,
  generation: number
): Promise<{
  hydratedCards: HydratedSuggestion[]
  error: string | null
  diagnosticsPatch: Partial<LiveSuggestionDiagnosticsSnapshot>
}> {
  const settings = useSettingsStore.getState()
  const translationId = settings.primaryTranslationId
  if (!translationId) {
    return { hydratedCards: [], error: null, diagnosticsPatch: {} }
  }

  const installedIds = useBibleStore.getState().installedBibles.map((t) => t.id)
  const searchTranslationIds = resolveSearchTranslationIds({
    mode: settings.searchCorpusMode ?? 'automatic',
    displayTranslationId: translationId,
    selectedIds: settings.searchTranslationIds,
    installedIds: installedIds.length > 0 ? installedIds : null
  })

  const res = await window.api.retrieval.search(trigger.queryText, {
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
    return { hydratedCards: [], error: null, diagnosticsPatch: {} }
  }
  if (!res.success || !res.data) {
    return {
      hydratedCards: [],
      error: res.error?.message ?? 'Live search failed.',
      diagnosticsPatch: {}
    }
  }

  const hydrate = await window.api.bible.hydrateCanonicalRefs(
    translationId,
    res.data.candidates.map((candidate) => ({
      canonicalVerseId: candidate.canonicalVerseId,
      spanEndVerseId: candidate.spanEndVerseId,
      score: candidate.score,
      sources: candidate.sources
    }))
  )
  if (generation !== searchGeneration) {
    return { hydratedCards: [], error: null, diagnosticsPatch: {} }
  }
  if (!hydrate.success || !hydrate.data) {
    return {
      hydratedCards: [],
      error: 'Could not hydrate live suggestion verses.',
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
    candidates: res.data.candidates,
    referenceLabels: labels,
    snippets,
    rrfK: res.data.fusionDebug?.rrfK
  })

  const currentCandidateIds = new Set(res.data.candidates.map((c) => c.canonicalVerseId))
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
    diagnosticsPatch: {
      atMs: Date.now(),
      lastSearchMs: Date.now(),
      lastCandidateCount: res.data.candidates.length,
      retrievalPartialSemantic: res.data.partial.semantic,
      semanticOutcome: res.data.partial.semanticOutcome,
      lastFusion: res.data.fusionDebug ?? null,
      lastCandidates: res.data.candidates,
      tracker: tracker.snapshot()
    }
  }
}

const MAX_RECENT_CARDS = 12

function mergeCardsForSearchResult(
  hydratedCards: HydratedSuggestion[],
  frozenRefId: string | null,
  currentCards: HydratedSuggestion[],
  currentRecent: HydratedSuggestion[]
): { cards: HydratedSuggestion[]; recentCards: HydratedSuggestion[] } {
  if (hydratedCards.length === 0) {
    // Successful abstention retires the previous spoken answer. A card under
    // the pointer and proactive speaker memory remain actionable.
    hydratedCards = currentCards.filter(
      (card) => card.memoryHint || card.canonicalVerseId === frozenRefId
    )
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
  lastError: null,
  diagnostics: emptyDiagnostics(),

  setEnabled: (enabled) => {
    if (!enabled) {
      precedingPassage = null
      answeredPartial = null
      assembler.reset()
      tracker.reset()
      searchGeneration += 1
      set({
        enabled: false,
        cards: [],
        recentCards: [],
        frozenRefId: null,
        lastError: null,
        diagnostics: emptyDiagnostics()
      })
      return
    }
    set({ enabled: true, lastError: null })
  },

  reset: () => {
    precedingPassage = null
    answeredPartial = null
    assembler.reset()
    tracker.reset()
    searchGeneration += 1
    set({
      cards: [],
      recentCards: [],
      frozenRefId: null,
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

  setFrozenRefId: (frozenRefId) => set({ frozenRefId }),

  recallRecent: (card) => {
    set((state) => ({
      cards: [card, ...state.cards.filter((c) => c.canonicalVerseId !== card.canonicalVerseId)],
      recentCards: state.recentCards.filter((c) => c.canonicalVerseId !== card.canonicalVerseId)
    }))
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
        // Direct spoken scripture results immediately supersede proactive memory cards (AI-20).
        const hasDirectHits = result.hydratedCards.length > 0
        const baseCards = hasDirectHits ? state.cards.filter((c) => !c.memoryHint) : state.cards
        const frozenNonMemory =
          hasDirectHits &&
          state.cards.some((c) => c.canonicalVerseId === state.frozenRefId && c.memoryHint)
            ? null
            : state.frozenRefId
        const merged = mergeCardsForSearchResult(
          result.hydratedCards,
          frozenNonMemory,
          baseCards,
          state.recentCards
        )
        return {
          cards: merged.cards,
          recentCards: merged.recentCards,
          ...(frozenNonMemory !== state.frozenRefId ? { frozenRefId: frozenNonMemory } : {}),
          lastError: null,
          diagnostics: { ...state.diagnostics, ...result.diagnosticsPatch }
        }
      })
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
      cards: state.cards.filter((c) => c.canonicalVerseId !== card.canonicalVerseId)
    }))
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
