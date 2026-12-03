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
  slide: ProjectSlide | undefined
): ServiceEventInput[] {
  const events: ServiceEventInput[] = []
  if (item) {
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
  } else if (slide?.scripture) {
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

/**
 * Record a successful Live transition. Never throws into the UI path.
 * Creates a FIRST_LIVE fallback run when none is active.
 */
export function recordLiveTransition(args: {
  action: OperatorActionKind
  previousLiveId: string
  nextLiveId: string
  nextSlides: ProjectSlide[]
  nextSlideId: string
  planTitle?: string
  planId?: string | null
}): void {
  const previous = findItem(args.previousLiveId)
  const next = findItem(args.nextLiveId)
  const slide = args.nextSlides.find((s) => s.id === args.nextSlideId)

  void (async () => {
    const runId = await ensureServiceRunForLive({
      title: args.planTitle,
      planId: args.planId
    })
    if (!runId) return

    // Bind before factual append so take/slide pairs are not dropped while unbound.
    await syncLyricTrackingForLiveItem({
      runId,
      nextItem: next,
      initialSlideId: slide?.id,
      slides: args.nextSlides
    })

    const batch: ServiceEventInput[] = [
      operatorAction(args.action),
      ...songBoundaryEvents(previous, next),
      ...agendaItemEvents(next, slide)
    ]
    useServiceEventStore.getState().appendBatch(batch, runId)
  })()
}

/** Live slide advance/back within the same agenda item (no item change). */
export function recordLiveSlideChange(args: {
  action: 'next' | 'previous'
  liveId: string
  slide: ProjectSlide
}): void {
  void (async () => {
    const runId = await ensureServiceRunForLive()
    if (!runId) return
    const item = findItem(args.liveId)
    const batch: ServiceEventInput[] = [operatorAction(args.action)]
    if (!item && args.slide.scripture) {
      const ref = args.slide.scripture.primary.reference
      batch.push({
        eventType: 'AGENDA_ITEM_DISPLAYED',
        source: 'OPERATOR',
        payload: {
          payloadVersion: 1,
          itemId: `scripture:${ref}`,
          itemType: 'scripture',
          title: ref,
          triggerSource: args.slide.scripture.triggerSource ?? 'manual_search'
        }
      })
    }
    batch.push({
      eventType: 'SLIDE_DISPLAYED',
      source: 'OPERATOR',
      payload: {
        payloadVersion: 1,
        slideId: args.slide.id,
        itemId: item?.id,
        textPreview: textPreview(args.slide.text)
      }
    })
    useServiceEventStore.getState().appendBatch(batch, runId)
  })()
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
