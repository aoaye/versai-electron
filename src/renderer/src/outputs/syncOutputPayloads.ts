import { lyricPage, lyricSteps } from '../../../shared/lyricPages'
import {
  buildAudiencePayload,
  buildStagePayloadForRoute,
  buildStreamPayload,
  type OutputSnapshot
} from '../utils/outputPayloads'
import { resolveContentTypeForCue } from '../../../shared/displayTemplates'
import {
  PRIMARY_STAGE_ROUTE_ID,
  defaultStageRouteLibrary,
  getStageRoute,
  normaliseStageRouteLibrary
} from '../../../shared/stageRoutes'
import {
  buildMusicianChordViewModel,
  normaliseStageProfileLibrary
} from '../../../shared/stageProfiles'
import {
  useMediaStore,
  useOutputStore,
  usePresentationStore,
  useServiceFlowStore,
  useSettingsStore
} from '../stores'
import { useStageRuntimeStore } from '../stores/stageRuntimeStore'
import { getStageChordContextCache } from './stageChordContextCache'
import { resolveProgramAudioMuteFlags } from './audioOwner'

/** Push current committed Live payloads to all output windows (incl. Stage routes). */
export function syncOutputPayloads(): void {
  const {
    isBlackout,
    isLogoOnly,
    isClear,
    isFrozen,
    frozenSnapshot,
    liveOutputText,
    stageNotice,
    openOutputWindows
  } = useOutputStore.getState()
  const { liveBackgroundMedia, livePlayback } = useMediaStore.getState()
  const { liveSlideId, liveSlides } = usePresentationStore.getState()
  const runtime = useStageRuntimeStore.getState()
  const isTimerActive = runtime.countdownDisplay.isActive
  const countdownTimeLeft = runtime.countdownDisplay.secondsLeft
  const {
    defaultTransition,
    defaultTransitionDuration,
    scriptureVerseLayout,
    churchLogoPath,
    defaultPresentationFont,
    outputs,
    displayTemplates,
    displayTemplateAssignments,
    stageProfiles,
    stageRoutes,
    secondaryTranslationId,
    audioRouting
  } = useSettingsStore.getState()
  const activeRoutingProfile = audioRouting?.profiles.find(
    (p) => p.id === audioRouting.activeProfileId
  )
  const audioFlags = resolveProgramAudioMuteFlags({
    openOutputWindows,
    audioRoutingEnabled: Boolean(activeRoutingProfile?.enabled),
    streamBackgroundMode: outputs?.stream?.backgroundMode
  })
  const { liveId, items, liveItem: captured } = useServiceFlowStore.getState()
  const liveItem =
    captured?.id === liveId
      ? captured
      : liveId
        ? items.find((item) => item.id === liveId)
        : undefined
  const liveSlide = liveSlides.find((slide) => slide.id === liveSlideId) ?? liveSlides[0]
  const chordCtx = getStageChordContextCache()

  const holdFrozen = isFrozen && frozenSnapshot !== null
  const effectiveLiveSlides = holdFrozen ? frozenSnapshot.liveSlides : liveSlides
  const effectiveLiveSlideId = holdFrozen ? frozenSnapshot.liveSlideId : liveSlideId
  const effectiveLiveOutputText = holdFrozen ? frozenSnapshot.liveOutputText : liveOutputText
  const effectiveLiveBackgroundMedia = holdFrozen
    ? frozenSnapshot.liveBackgroundMedia
    : liveBackgroundMedia
  const effectiveLiveContentType = holdFrozen
    ? frozenSnapshot.liveContentType
    : resolveContentTypeForCue({
        itemType: liveItem?.type,
        slide: liveSlide
      })

  const profileLibrary = normaliseStageProfileLibrary(stageProfiles)
  const routeLibrary = stageRoutes
    ? normaliseStageRouteLibrary(stageRoutes, profileLibrary.activeProfileId)
    : defaultStageRouteLibrary(profileLibrary.activeProfileId)

  const snapshot: OutputSnapshot = {
    isBlackout,
    isLogoOnly,
    isClear,
    liveOutputText: effectiveLiveOutputText,
    liveBackgroundMedia: effectiveLiveBackgroundMedia,
    playback: livePlayback,
    lyricStep: usePresentationStore.getState().lyricStep,
    liveSlideId: effectiveLiveSlideId,
    liveSlides: effectiveLiveSlides,
    isTimerActive,
    countdownTimeLeft,
    defaultTransition,
    defaultTransitionDuration,
    scriptureVerseLayout,
    churchLogoPath,
    defaultPresentationFont,
    outputs,
    displayTemplates,
    displayTemplateAssignments,
    stageProfiles: profileLibrary,
    stageRoutes: routeLibrary,
    secondaryTranslationId,
    currentTime: new Date(),
    liveContentType: effectiveLiveContentType,
    itemNotes: holdFrozen ? frozenSnapshot.itemNotes : (liveItem?.notes ?? null),
    slideNotes: holdFrozen ? frozenSnapshot.slideNotes : (liveSlide?.notes ?? null),
    serviceElapsedMs: runtime.serviceMs,
    operatorMessage: null, // per-route targeting applied in buildStagePayloadForRoute
    stageNotice,
    lyricTracking: holdFrozen ? frozenSnapshot.lyricTracking : chordCtx.lyricTracking,
    songStructure: holdFrozen ? frozenSnapshot.songStructure : chordCtx.songStructure,
    suggestedSlideId: holdFrozen ? frozenSnapshot.suggestedSlideId : chordCtx.suggestedSlideId,
    itemDisplayKey: holdFrozen ? frozenSnapshot.itemDisplayKey : chordCtx.itemDisplayKey,
    muteAudienceProgramAudio: audioFlags.muteAudience,
    muteStreamProgramAudio: audioFlags.muteStream
  }

  const runtimeSlice = {
    countdownDisplay: runtime.countdownDisplay,
    message: runtime.message,
    serviceMs: runtime.serviceMs
  }

  const until = useOutputStore.getState().testUntil
  const pattern = until && until > Date.now() && isBlackout ? { testUntil: until } : {}
  window.api.audience.sendSyncPayload({ ...buildAudiencePayload(snapshot), ...pattern })
  window.api.stream?.sendSyncPayload({ ...buildStreamPayload(snapshot), ...pattern })

  const enabledRoutes = routeLibrary.routes.filter((route) => route.enabled)
  const routesToSync =
    enabledRoutes.length > 0
      ? enabledRoutes
      : [getStageRoute(routeLibrary, PRIMARY_STAGE_ROUTE_ID)!].filter(Boolean)

  for (const route of routesToSync) {
    const payload = buildStagePayloadForRoute(snapshot, route, runtimeSlice)
    if (route.id === PRIMARY_STAGE_ROUTE_ID && !isBlackout && !isClear && !isLogoOnly) {
      const idx = effectiveLiveSlides.findIndex((s) => s.id === effectiveLiveSlideId)
      const structure = snapshot.songStructure
      const model =
        structure && snapshot.lyricTracking
          ? buildMusicianChordViewModel({
              structure,
              lyricTracking: snapshot.lyricTracking,
              liveSlideId: effectiveLiveSlideId,
              options: { lookAheadOccurrences: 0, capo: 0, notationSystem: 'letter' },
              itemDisplayKey: snapshot.itemDisplayKey
            })
          : null
      const rows = model && 'value' in model ? model.value?.rows : []
      const upcoming = idx < 0 ? undefined : effectiveLiveSlides[idx + 1]
      payload.browserStage = {
        next:
          upcoming?.alternateLyrics && outputs?.stage
            ? lyricPage(upcoming, outputs.stage, 0, lyricSteps(upcoming, outputs)).text
            : (upcoming?.text ?? ''),
        key:
          snapshot.itemDisplayKey ??
          structure?.version.meta.defaultKey ??
          structure?.version.meta.originalKey ??
          '',
        chords: (rows ?? [])
          .filter((row) => row.kind === 'current' && row.chords.length)
          .slice(0, 16)
          .map((row) => row.chords.slice(0, 16).map((c) => c.rendered))
      }
    }
    if (route.id === PRIMARY_STAGE_ROUTE_ID && holdFrozen) payload.browserFrozen = true
    window.api.stage?.sendRouteSyncPayload(route.id, { ...payload, ...pattern })
  }
}

/**
 * Open a Stage route window then push the current Live snapshot (never Preview).
 * Call after operator enable or hotplug reconnect.
 * Returns false when main denies the open (e.g. CAPABILITY_DENIED).
 */
export async function openStageRouteAndSync(routeId: string, displayId?: number): Promise<boolean> {
  const res = await window.api.stage?.openRouteWindow(routeId, displayId)
  if (res && res.success === false) {
    return false
  }
  // Defer one tick so the renderer can subscribe to sync before payload arrives.
  await Promise.resolve()
  syncOutputPayloads()
  return true
}
