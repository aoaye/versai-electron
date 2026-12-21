import { lyricPage, lyricSteps } from '../../../shared/lyricPages'
import type {
  AppSettings,
  AudiencePayload,
  OutputProfile,
  ProjectSlide,
  StagePayload,
  StreamPayload,
  TranslationDisplayMode
} from '../../../shared/types'
import { isScriptureSlide } from '../../../shared/scriptureSlide'
import { resolveTranslationDisplay } from '../../../shared/translationSelection'
import {
  defaultDisplayTemplateAssignments,
  defaultOutputAspectDescriptors,
  materializeVariant,
  normaliseDisplayTemplates,
  resolveDisplayTemplate,
  resolveVariant,
  type DisplayContentType,
  type DisplayTemplate,
  type OutputAspectDescriptor
} from '../../../shared/displayTemplates'
import {
  buildStageWidgetDataMap,
  defaultStageProfileLibrary,
  getStageProfileById,
  normaliseStageProfileLibrary,
  type StageProfileLibrary,
  type StageSelectorContext
} from '../../../shared/stageProfiles'
import {
  PRIMARY_STAGE_ROUTE_ID,
  defaultStageRouteLibrary,
  getStageRoute,
  normaliseStageRouteLibrary,
  type StageRoute
} from '../../../shared/stageRoutes'
import { messageForProfile } from '../../../shared/stageMessages'
import type { StageRuntimeSnapshot } from '../../../shared/stageRuntime'

export interface OutputSnapshot {
  isBlackout: boolean
  isLogoOnly: boolean
  isClear: boolean
  liveOutputText: string
  liveBackgroundMedia?: string
  playback?: AudiencePayload['playback']
  lyricStep?: number
  liveSlideId: string
  liveSlides: ProjectSlide[]
  isTimerActive: boolean
  countdownTimeLeft: number
  defaultTransition: 'cut' | 'dissolve' | 'fade'
  defaultTransitionDuration: number
  scriptureVerseLayout?: AppSettings['scriptureVerseLayout']
  churchLogoPath?: string
  defaultPresentationFont?: AppSettings['defaultPresentationFont']
  outputs?: AppSettings['outputs']
  displayTemplates?: AppSettings['displayTemplates']
  displayTemplateAssignments?: AppSettings['displayTemplateAssignments']
  stageProfiles?: StageProfileLibrary
  stageRoutes?: import('../../../shared/stageRoutes').StageRouteLibrary
  secondaryTranslationId?: string | null
  currentTime: Date
  /**
   * From live ProjectItem.type when live; drives assignment matrix row (VRS-123).
   * Scripture slides still resolve as scripture via resolveDisplayTemplate.
   */
  liveContentType?: DisplayContentType
  /**
   * Optional per-output canvas sizes for aspect variant resolution (VRS-159).
   * When omitted, defaults match audience 1920×1080 / stage 1280×720 / stream 1920×1080.
   */
  outputAspects?: OutputAspectDescriptor[]
  /** Lyric tracking for next-section / chords widgets (VRS-176 / VRS-183). */
  lyricTracking?: StageSelectorContext['lyricTracking']
  /** Canonical song structure for chord anchors (VRS-183). */
  songStructure?: StageSelectorContext['songStructure']
  suggestedSlideId?: StageSelectorContext['suggestedSlideId']
  itemDisplayKey?: StageSelectorContext['itemDisplayKey']
  itemNotes?: string | null
  slideNotes?: string | null
  serviceElapsedMs?: number | null
  operatorMessage?: string | null
  stageNotice?: import('../../../shared/types').StageNotice | null
  muteAudienceProgramAudio?: boolean
  muteStreamProgramAudio?: boolean
}

function projected(
  snapshot: OutputSnapshot,
  profile: OutputProfile
): Pick<StreamPayload, 'activeLiveSlide' | 'liveOutputText'> {
  const slide = activeSlide(snapshot)
  if (
    slide &&
    (slide.alternateLyrics || (snapshot.liveContentType === 'song' && profile.maxLinesPerSlide))
  ) {
    const page = lyricPage(
      slide,
      profile,
      snapshot.lyricStep ?? 0,
      lyricSteps(slide, snapshot.outputs)
    )
    return { activeLiveSlide: page, liveOutputText: page.text }
  }
  return { activeLiveSlide: slide, liveOutputText: snapshot.liveOutputText }
}
function activeSlide(snapshot: OutputSnapshot): ProjectSlide | undefined {
  return snapshot.liveSlides.find((slide) => slide.id === snapshot.liveSlideId)
}

function isLiveScriptureFromSnapshot(snapshot: OutputSnapshot): boolean {
  return isScriptureSlide(activeSlide(snapshot))
}

const DEFAULT_AUDIENCE_PROFILE: OutputProfile = {
  id: 'audience',
  backgroundMode: 'theme',
  translationDisplay: 'primary'
}

const DEFAULT_STAGE_PROFILE: OutputProfile = {
  id: 'stage',
  backgroundMode: 'black',
  translationDisplay: 'primary'
}

const DEFAULT_STREAM_PROFILE: OutputProfile = {
  id: 'stream',
  backgroundMode: 'black',
  translationDisplay: 'primary'
}

function withNormalizedProfile(profile: OutputProfile): OutputProfile {
  return {
    ...profile,
    translationDisplay: profile.translationDisplay ?? 'primary'
  }
}

function resolvedDisplay(snapshot: OutputSnapshot, profile: OutputProfile): TranslationDisplayMode {
  return resolveTranslationDisplay(
    profile.translationDisplay,
    Boolean(snapshot.secondaryTranslationId)
  )
}

function resolvedTemplate(
  snapshot: OutputSnapshot,
  outputId: 'audience' | 'stage' | 'stream'
): DisplayTemplate {
  const base = resolveDisplayTemplate({
    templates: snapshot.displayTemplates ?? normaliseDisplayTemplates(undefined),
    assignments: snapshot.displayTemplateAssignments ?? defaultDisplayTemplateAssignments(),
    outputId,
    slide: activeSlide(snapshot),
    contentType: snapshot.liveContentType
  })
  const aspects = snapshot.outputAspects ?? defaultOutputAspectDescriptors()
  const aspect = aspects.find((entry) => entry.outputId === outputId) ?? {
    outputId,
    width: base.referenceWidth,
    height: base.referenceHeight
  }
  const resolved = resolveVariant({
    template: base,
    outputWidth: aspect.width,
    outputHeight: aspect.height,
    declaredTarget: aspect.declaredTarget
  })
  // Payloads carry the materialized template; fitMode is implied by matching
  // reference geometry to the output (letterbox/crop applied at AvailableBox time).
  return resolved.template
}

/** Resolve template + variant for an output without building a full payload. */
export function resolveOutputDisplayTemplate(
  snapshot: OutputSnapshot,
  outputId: 'audience' | 'stage' | 'stream'
): ReturnType<typeof resolveVariant> {
  const base = resolveDisplayTemplate({
    templates: snapshot.displayTemplates ?? normaliseDisplayTemplates(undefined),
    assignments: snapshot.displayTemplateAssignments ?? defaultDisplayTemplateAssignments(),
    outputId,
    slide: activeSlide(snapshot),
    contentType: snapshot.liveContentType
  })
  const aspects = snapshot.outputAspects ?? defaultOutputAspectDescriptors()
  const aspect = aspects.find((entry) => entry.outputId === outputId) ?? {
    outputId,
    width: base.referenceWidth,
    height: base.referenceHeight
  }
  return resolveVariant({
    template: base,
    outputWidth: aspect.width,
    outputHeight: aspect.height,
    declaredTarget: aspect.declaredTarget
  })
}

// Keep materializeVariant reachable for tests / VRS-120 consumers via this module.
export { materializeVariant, resolveVariant }

export function buildAudiencePayload(snapshot: OutputSnapshot): AudiencePayload {
  const profile = withNormalizedProfile(snapshot.outputs?.audience || DEFAULT_AUDIENCE_PROFILE)
  return {
    isBlackout: snapshot.isBlackout,
    isLogoOnly: snapshot.isLogoOnly,
    isClear: snapshot.isClear,
    ...projected(snapshot, profile),
    isLiveScripture: isLiveScriptureFromSnapshot(snapshot),
    liveBackgroundMedia: snapshot.liveBackgroundMedia,
    isTimerActive: snapshot.isTimerActive,
    countdownTimeLeft: snapshot.countdownTimeLeft,
    defaultTransition: snapshot.defaultTransition,
    defaultTransitionDuration: snapshot.defaultTransitionDuration,
    scriptureVerseLayout: snapshot.scriptureVerseLayout,
    churchLogoPath: snapshot.churchLogoPath,
    defaultPresentationFont: snapshot.defaultPresentationFont,
    translationDisplay: resolvedDisplay(snapshot, profile),
    template: resolvedTemplate(snapshot, 'audience'),
    profile,
    ...(snapshot.muteAudienceProgramAudio !== undefined
      ? { muteProgramAudio: snapshot.muteAudienceProgramAudio }
      : {}),
    playback: snapshot.playback
  }
}

export function buildStagePayloadForRoute(
  snapshot: OutputSnapshot,
  route: StageRoute,
  runtime?: Pick<StageRuntimeSnapshot, 'countdownDisplay' | 'message' | 'serviceMs'> | null
): StagePayload {
  const profile = withNormalizedProfile(snapshot.outputs?.stage || DEFAULT_STAGE_PROFILE)
  const library = snapshot.stageProfiles
    ? normaliseStageProfileLibrary(snapshot.stageProfiles)
    : defaultStageProfileLibrary()
  const stageProfile = getStageProfileById(library, route.profileId)
  const countdownDisplay = runtime?.countdownDisplay
  const isTimerActive = countdownDisplay?.isActive ?? snapshot.isTimerActive
  const countdownTimeLeft = countdownDisplay?.secondsLeft ?? snapshot.countdownTimeLeft
  const serviceElapsedMs = runtime?.serviceMs ?? snapshot.serviceElapsedMs ?? null
  const targetedMessage = messageForProfile(
    runtime?.message ?? null,
    route.profileId,
    runtime?.serviceMs ?? null
  )
  // When runtime is provided, targeting is authoritative — never fall back to a
  // shared snapshot message (that would leak non-targeted text to other routes).
  const operatorMessage = runtime != null ? targetedMessage : (snapshot.operatorMessage ?? null)
  const selectorCtx: StageSelectorContext = {
    liveSlideId: snapshot.liveSlideId,
    liveSlides: snapshot.liveSlides.map((s) =>
      s.alternateLyrics
        ? {
            ...lyricPage(
              s,
              profile,
              s.id === snapshot.liveSlideId ? (snapshot.lyricStep ?? 0) : 0,
              lyricSteps(s, snapshot.outputs)
            ),
            id: s.id
          }
        : s
    ),
    lyricTracking: snapshot.lyricTracking,
    songStructure: snapshot.songStructure,
    suggestedSlideId: snapshot.suggestedSlideId,
    itemDisplayKey: snapshot.itemDisplayKey,
    itemNotes: snapshot.itemNotes,
    slideNotes: snapshot.slideNotes ?? activeSlide(snapshot)?.notes,
    currentTime: snapshot.currentTime,
    serviceElapsedMs,
    isTimerActive,
    countdownTimeLeft,
    operatorMessage
  }
  return {
    routeId: route.id,
    routeName: route.name,
    bindingStatus: route.bindingStatus,
    isBlackout: snapshot.isBlackout,
    isLogoOnly: snapshot.isLogoOnly,
    isClear: snapshot.isClear,
    ...projected(snapshot, profile),
    isLiveScripture: isLiveScriptureFromSnapshot(snapshot),
    isTimerActive,
    countdownTimeLeft,
    currentTime: snapshot.currentTime,
    serviceElapsedMs,
    churchLogoPath: snapshot.churchLogoPath,
    defaultPresentationFont: snapshot.defaultPresentationFont,
    translationDisplay: resolvedDisplay(snapshot, profile),
    template: resolvedTemplate(snapshot, 'stage'),
    profile,
    stageProfile,
    widgetData: buildStageWidgetDataMap(stageProfile, selectorCtx),
    stageNotice: snapshot.stageNotice ?? null,
    playback: snapshot.playback
  }
}

export function buildStagePayload(
  snapshot: OutputSnapshot,
  runtime?: Pick<StageRuntimeSnapshot, 'countdownDisplay' | 'message' | 'serviceMs'> | null
): StagePayload {
  const library = snapshot.stageProfiles
    ? normaliseStageProfileLibrary(snapshot.stageProfiles)
    : defaultStageProfileLibrary()
  const routes = snapshot.stageRoutes
    ? normaliseStageRouteLibrary(snapshot.stageRoutes, library.activeProfileId)
    : defaultStageRouteLibrary(library.activeProfileId)
  const primary = getStageRoute(routes, PRIMARY_STAGE_ROUTE_ID) ??
    routes.routes[0] ?? {
      id: PRIMARY_STAGE_ROUTE_ID,
      name: 'Stage',
      profileId: library.activeProfileId,
      enabled: false,
      bindingStatus: 'available' as const
    }
  return buildStagePayloadForRoute(snapshot, primary, runtime)
}

export function buildStreamPayload(snapshot: OutputSnapshot): StreamPayload {
  const profile = withNormalizedProfile(snapshot.outputs?.stream || DEFAULT_STREAM_PROFILE)
  return {
    isBlackout: snapshot.isBlackout,
    isLogoOnly: snapshot.isLogoOnly,
    isClear: snapshot.isClear,
    ...projected(snapshot, profile),
    isLiveScripture: isLiveScriptureFromSnapshot(snapshot),
    liveBackgroundMedia: snapshot.liveBackgroundMedia,
    isTimerActive: snapshot.isTimerActive,
    countdownTimeLeft: snapshot.countdownTimeLeft,
    churchLogoPath: snapshot.churchLogoPath,
    defaultPresentationFont: snapshot.defaultPresentationFont,
    translationDisplay: resolvedDisplay(snapshot, profile),
    template: resolvedTemplate(snapshot, 'stream'),
    profile,
    ...(snapshot.muteStreamProgramAudio !== undefined
      ? { muteProgramAudio: snapshot.muteStreamProgramAudio }
      : {}),
    playback: snapshot.playback
  }
}
