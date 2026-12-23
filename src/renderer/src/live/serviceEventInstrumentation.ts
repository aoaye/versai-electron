import type { PresentationPreviewSource } from '../../../shared/presentationSource'
import { resolveLiveSongIdentity } from './liveSongIdentity'
import type { ProjectItem, ProjectSlide } from '../../../shared/types'
import type {
  OperatorActionKind,
  ServiceEventInput,
  ServiceRunStartSource
} from '../../../shared/serviceEvents'
import { useServiceEventStore } from '../stores/serviceEventStore'
import { useServiceFlowStore } from '../stores/serviceFlowStore'
import { useServiceStartPromptStore } from '../stores/serviceStartPromptStore'
import { useSettingsStore } from '../stores/settingsStore'
import { syncLyricTrackingForLiveItem } from './lyricTrackingLiveBind'
import { projectItemsToPlanSnapshot } from '../serviceUnderstanding/planSnapshotFromProject'

/**
 * Ensure an ACTIVE run exists before recording Live facts.
 * Fire-and-forget friendly: callers must not await on the render path.
 * Returns the run id when ready, or null if start failed.
 */
export async function ensureServiceRunForLive(options?: {
  title?: string
  planId?: string | null
  startSource?: ServiceRunStartSource
  suppressFallbackNotice?: boolean
}): Promise<string | null> {
  const store = useServiceEventStore.getState()
  if (store.openRun?.status === 'ACTIVE') {
    return store.openRun.id
  }
  if (store.openRun?.status === 'INTERRUPTED') {
    store.setFallbackNotice(
      'A previous service was interrupted. End or discard it before starting a new one.'
    )
    return null
  }

  const startSource = options?.startSource ?? 'FIRST_LIVE'
  if (
    (startSource === 'FIRST_LIVE' || startSource === 'TRANSCRIPTION') &&
    !options?.suppressFallbackNotice &&
    useSettingsStore.getState().promptBeforeAutoStartService !== false
  ) {
    const promptStore = useServiceStartPromptStore.getState()
    if (!promptStore.open) {
      promptStore.openPrompt({
        trigger: startSource === 'FIRST_LIVE' ? 'auto-live' : 'auto-transcription',
        title: options?.title,
        planId: options?.planId
      })
    }
    return null
  }

  const title =
    options?.title?.trim() ||
    store.planTitleHint?.trim() ||
    (startSource === 'EXPLICIT' ? '' : 'Untitled service')
  if (!title) return null

  const planId = options?.planId ?? store.planIdHint ?? null
  const items = useServiceFlowStore.getState().items
  const planSnapshot = projectItemsToPlanSnapshot(items, planId)

  const runInput = {
    title,
    planId,
    startSource,
    planSnapshot
  }
  const run = options?.suppressFallbackNotice
    ? await store.startRun(runInput, { suppressFallbackNotice: true })
    : await store.startRun(runInput)
  if (run) {
    if (startSource !== 'EXPLICIT' && !options?.suppressFallbackNotice) {
      const reason =
        startSource === 'FIRST_LIVE'
          ? 'when you went Live'
          : startSource === 'RECORDING'
            ? 'when recording started'
            : 'when transcription started'
      store.setFallbackNotice(`Service started automatically ${reason}. End Service when finished.`)
    }
    return run.id
  }

  // Store may be desynced from main (e.g. IPC start elsewhere) — hydrate and reuse ACTIVE only.
  const hydrated = await store.hydrateOpenRun()
  if (hydrated?.status === 'ACTIVE') {
    return hydrated.id
  }
  if (hydrated?.status === 'INTERRUPTED') {
    store.setFallbackNotice(
      'A previous service was interrupted. End or discard it before starting a new one.'
    )
  }
  return null
}

/**
 * Fallback boundary for explicit recording / transcription starts (VRS-141 / later explicit
 * transcription start). Do not call from automatic capture-boot ASR — that is not an explicit
 * service boundary.
 */
export function ensureServiceRunForFallback(startSource: 'RECORDING' | 'TRANSCRIPTION'): void {
  void ensureServiceRunForLive({ startSource })
}

function textPreview(text: string | undefined): string | undefined {
  if (!text) return undefined
  return text.length > 120 ? `${text.slice(0, 117)}...` : text
}

function agendaItemEvents(
  item: ProjectItem | undefined,
  slide: ProjectSlide | undefined,
  advance = false
): ServiceEventInput[] {
  const events: ServiceEventInput[] = []
  if (item && !advance) {
    events.push({
      eventType: 'AGENDA_ITEM_DISPLAYED',
      source: 'OPERATOR',
      payload: {
        payloadVersion: 1,
        itemId: item.id,
        itemType: item.type,
        title: item.title,
        ...(item.type === 'scripture'
          ? { triggerSource: slide?.scripture?.triggerSource ?? 'planned_agenda' }
          : {})
      }
    })
  } else if (!item && slide?.scripture) {
    const ref = slide.scripture.primary.reference
    events.push({
      eventType: 'AGENDA_ITEM_DISPLAYED',
      source: 'OPERATOR',
      payload: {
        payloadVersion: 1,
        itemId: `scripture:${ref}`,
        itemType: 'scripture',
        title: ref,
        triggerSource: slide.scripture.triggerSource ?? 'manual_search'
      }
    })
  }
  if (slide) {
    events.push({
      eventType: 'SLIDE_DISPLAYED',
      source: 'OPERATOR',
      payload: {
        payloadVersion: 1,
        slideId: slide.id,
        itemId: item?.id,
        textPreview: textPreview(slide.text)
      }
    })
  }
  return events
}

function songBoundaryEvents(
  previous: ProjectItem | undefined,
  next: ProjectItem | undefined
): ServiceEventInput[] {
  const events: ServiceEventInput[] = []
  const prevIsSong = previous?.type === 'song'
  const nextIsSong = next?.type === 'song'
  if (prevIsSong && previous && (!nextIsSong || previous.id !== next?.id)) {
    events.push({
      eventType: 'SONG_ENDED',
      source: 'SYSTEM',
      payload: {
        payloadVersion: 1,
        itemId: previous.id,
        title: previous.title
      }
    })
  }
  if (nextIsSong && next && (!prevIsSong || previous?.id !== next.id)) {
    events.push({
      eventType: 'SONG_STARTED',
      source: 'SYSTEM',
      payload: {
        payloadVersion: 1,
        itemId: next.id,
        title: next.title
      }
    })
  }
  return events
}

function operatorAction(action: OperatorActionKind, detail?: string): ServiceEventInput {
  return {
    eventType: 'OPERATOR_ACTION',
    source: 'OPERATOR',
    payload: {
      payloadVersion: 1,
      action,
      detail
    }
  }
}

function findItem(itemId: string | undefined): ProjectItem | undefined {
  if (!itemId) return undefined
  return useServiceFlowStore.getState().items.find((item) => item.id === itemId)
}

interface LiveTake {
  item?: ProjectItem
  slide?: ProjectSlide
  slides: ProjectSlide[]
}
// Service IDs may be restored after interruption. Never carry a song across that boundary.
let watching = false
function watchRun(): void {
  if (watching) return
  watching = true
  useServiceEventStore.subscribe(({ openRun }, previous) => {
    if (
      previous.openRun?.status !== 'ACTIVE' ||
      (openRun?.status === 'ACTIVE' && previous.openRun.id === openRun.id)
    )
      return
    generation++
    pendingWrite = undefined
    committed = undefined
    inFlight = undefined
    starting = undefined
    useServiceStartPromptStore.setState({ backfill: null })
  })
}
let generation = 0
let committed: { runId: string; item?: ProjectItem } | undefined
let pendingWrite: Promise<boolean> | undefined
let inFlight: Promise<void> | undefined
let starting: Promise<string | null> | undefined

function activeRunId(): string | undefined {
  const run = useServiceEventStore.getState().openRun
  return run?.status === 'ACTIVE' ? run.id : undefined
}

// Share automatic startup when more than one take arrives during the same IPC.
function runForTake(title?: string, planId?: string | null): Promise<string | null> {
  watchRun()
  const id = activeRunId()
  if (id) return Promise.resolve(id)
  if (useServiceStartPromptStore.getState().open) return Promise.resolve(null)
  if (starting) return starting
  const run = ensureServiceRunForLive({ title, planId })
  if (!useServiceStartPromptStore.getState().open) {
    starting = run
    const clear = (): void => {
      if (starting === run) starting = undefined
    }
    void run.then(clear, clear)
  }
  return run
}

function schedule(take: LiveTake, run: Promise<string | null>, action?: OperatorActionKind): void {
  const token = ++generation
  const task = run
    .then(async (runId) => {
      const current = (): boolean => token === generation && activeRunId() === runId
      if (!runId || !current()) return
      await syncLyricTrackingForLiveItem({
        runId,
        nextItem: take.item,
        initialSlideId: take.slide?.id,
        slides: take.slides,
        current
      })
      if (!current()) return
      // Supersede slow lookups, but an issued database write may still succeed.
      // Establish the next boundary from its acknowledgement, even on a rapid take.
      if (pendingWrite) await pendingWrite
      if (!current()) return
      const before = committed?.runId === runId ? committed.item : undefined
      const events = [
        ...(action ? [operatorAction(action)] : []),
        ...songBoundaryEvents(before, take.item),
        ...agendaItemEvents(take.item, take.slide)
      ]
      const write = useServiceEventStore.getState().appendBatch(events, runId)
      pendingWrite = write
      const saved = await write
      if (pendingWrite !== write) return // service ended or changed
      pendingWrite = undefined
      if (saved) committed = { runId, item: take.item }
    })
    .catch(() => {
      if (token === generation)
        useServiceEventStore.getState().setLastError('Could not log the live item.')
    })
  inFlight = task
  void task.then(() => {
    if (inFlight === task) inFlight = undefined
  })
}

function deferUntilConfirmation(take: LiveTake): boolean {
  const prompt = useServiceStartPromptStore.getState()
  if (!prompt.open || activeRunId()) return false
  ++generation
  useServiceStartPromptStore.setState({
    backfill: (runId) => schedule(take, Promise.resolve(runId))
  })
  return true
}

export function recordLiveTransition(args: {
  action: OperatorActionKind
  nextLiveId: string
  nextSlides: ProjectSlide[]
  nextSlideId: string
  source?: PresentationPreviewSource | null
  planTitle?: string
  planId?: string | null
}): void {
  const slide = args.nextSlides.find((s) => s.id === args.nextSlideId)
  const item = findItem(args.nextLiveId)
  const take = {
    slide,
    slides: args.nextSlides,
    item: resolveLiveSongIdentity(item, slide, args.nextLiveId ? null : args.source) ?? item
  }
  const run = runForTake(args.planTitle, args.planId)
  if (deferUntilConfirmation(take)) return
  useServiceStartPromptStore.setState({ backfill: null })
  schedule(take, run, args.action)
}

export function recordLiveSlideChange(args: {
  action: 'next' | 'previous'
  liveId: string
  slide: ProjectSlide
  slides?: ProjectSlide[]
  source?: PresentationPreviewSource | null
}): void {
  const item = findItem(args.liveId)
  const take = {
    slide: args.slide,
    slides: args.slides ?? [args.slide],
    item: resolveLiveSongIdentity(item, args.slide, args.liveId ? null : args.source) ?? item
  }
  const run = runForTake()
  if (deferUntilConfirmation(take)) return
  if (useServiceStartPromptStore.getState().backfill && activeRunId()) {
    useServiceStartPromptStore.setState({
      backfill: (runId) => schedule(take, Promise.resolve(runId))
    })
    return
  }
  const token = generation
  const pending = inFlight
  void run
    .then(async (runId) => {
      if (pending) await pending
      if (!runId || token !== generation || runId !== activeRunId()) return
      useServiceEventStore
        .getState()
        .appendBatch(
          [operatorAction(args.action), ...agendaItemEvents(take.item, take.slide, true)],
          runId
        )
    })
    .catch(() => useServiceEventStore.getState().setLastError('Could not log the live slide.'))
}

export function recordOutputModeChange(args: {
  action: OperatorActionKind
  mode: 'live' | 'blackout' | 'logo' | 'clear'
  previousMode: 'live' | 'blackout' | 'logo' | 'clear'
}): void {
  const store = useServiceEventStore.getState()
  if (store.openRun?.status !== 'ACTIVE') return
  store.appendBatch([
    operatorAction(args.action),
    {
      eventType: 'OUTPUT_MODE_CHANGED',
      source: 'OPERATOR',
      payload: {
        payloadVersion: 1,
        mode: args.mode,
        previousMode: args.previousMode
      }
    }
  ])
}

/** Audit Stage timer/message actions when a service run is ACTIVE (VRS-177). */
export function recordStageOperatorAction(
  action: 'stage-message' | 'stage-timer' | 'stage-route',
  detail: string
): void {
  const store = useServiceEventStore.getState()
  if (store.openRun?.status !== 'ACTIVE') return
  store.appendBatch([
    {
      eventType: 'OPERATOR_ACTION',
      source: 'OPERATOR',
      payload: {
        payloadVersion: 1,
        action,
        detail
      }
    }
  ])
}
