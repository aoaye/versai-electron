import type {
  AppSettings,
  AudiencePayload,
  DisplayTemplate,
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
  normaliseDisplayTemplates,
  resolveDisplayTemplate
} from '../../../shared/displayTemplates'

export interface OutputSnapshot {
  isBlackout: boolean
  isLogoOnly: boolean
  isClear: boolean
  liveOutputText: string
  liveBackgroundMedia?: string
  playback?: AudiencePayload['playback']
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
  secondaryTranslationId?: string | null
  currentTime: Date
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
  return resolveDisplayTemplate({
    templates: snapshot.displayTemplates ?? normaliseDisplayTemplates(undefined),
    assignments: snapshot.displayTemplateAssignments ?? defaultDisplayTemplateAssignments(),
    outputId,
    slide: activeSlide(snapshot)
  })
}

export function buildAudiencePayload(snapshot: OutputSnapshot): AudiencePayload {
  const profile = withNormalizedProfile(snapshot.outputs?.audience || DEFAULT_AUDIENCE_PROFILE)
  return {
    isBlackout: snapshot.isBlackout,
    isLogoOnly: snapshot.isLogoOnly,
    isClear: snapshot.isClear,
    activeLiveSlide: activeSlide(snapshot),
    liveOutputText: snapshot.liveOutputText,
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
    playback: snapshot.playback
  }
}

export function buildStagePayload(snapshot: OutputSnapshot): StagePayload {
  const profile = withNormalizedProfile(snapshot.outputs?.stage || DEFAULT_STAGE_PROFILE)
  return {
    isBlackout: snapshot.isBlackout,
    isLogoOnly: snapshot.isLogoOnly,
    isClear: snapshot.isClear,
    activeLiveSlide: activeSlide(snapshot),
    liveOutputText: snapshot.liveOutputText,
    isLiveScripture: isLiveScriptureFromSnapshot(snapshot),
    isTimerActive: snapshot.isTimerActive,
    countdownTimeLeft: snapshot.countdownTimeLeft,
    currentTime: snapshot.currentTime,
    churchLogoPath: snapshot.churchLogoPath,
    defaultPresentationFont: snapshot.defaultPresentationFont,
    translationDisplay: resolvedDisplay(snapshot, profile),
    template: resolvedTemplate(snapshot, 'stage'),
    profile,
    playback: snapshot.playback
  }
}

export function buildStreamPayload(snapshot: OutputSnapshot): StreamPayload {
  const profile = withNormalizedProfile(snapshot.outputs?.stream || DEFAULT_STREAM_PROFILE)
  return {
    isBlackout: snapshot.isBlackout,
    isLogoOnly: snapshot.isLogoOnly,
    isClear: snapshot.isClear,
    activeLiveSlide: activeSlide(snapshot),
    liveOutputText: snapshot.liveOutputText,
    isLiveScripture: isLiveScriptureFromSnapshot(snapshot),
    liveBackgroundMedia: snapshot.liveBackgroundMedia,
    isTimerActive: snapshot.isTimerActive,
    countdownTimeLeft: snapshot.countdownTimeLeft,
    churchLogoPath: snapshot.churchLogoPath,
    defaultPresentationFont: snapshot.defaultPresentationFont,
    translationDisplay: resolvedDisplay(snapshot, profile),
    template: resolvedTemplate(snapshot, 'stream'),
    profile,
    playback: snapshot.playback
  }
}
