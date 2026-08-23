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
import { normalizeOutputLayout } from './normalizeOutputLayout'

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
  scriptureBackground?: AppSettings['scriptureBackground']
  scriptureBackgroundCustomColor?: string
  scriptureFont?: AppSettings['scriptureFont']
  scriptureLayout?: AppSettings['scriptureLayout']
  scriptureVerseLayout?: AppSettings['scriptureVerseLayout']
  churchLogoPath?: string
  defaultPresentationFont?: AppSettings['defaultPresentationFont']
  outputs?: AppSettings['outputs']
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
  layout: 'full',
  backgroundMode: 'theme',
  translationDisplay: 'primary'
}

const DEFAULT_STAGE_PROFILE: OutputProfile = {
  id: 'stage',
  layout: 'full',
  backgroundMode: 'black',
  translationDisplay: 'primary'
}

const DEFAULT_STREAM_PROFILE: OutputProfile = {
  id: 'stream',
  layout: 'lower-third',
  backgroundMode: 'black',
  translationDisplay: 'primary'
}

function withNormalizedLayout(profile: OutputProfile): OutputProfile {
  return {
    ...profile,
    layout: normalizeOutputLayout(profile.layout),
    translationDisplay: profile.translationDisplay ?? 'primary'
  }
}

function resolvedDisplay(snapshot: OutputSnapshot, profile: OutputProfile): TranslationDisplayMode {
  return resolveTranslationDisplay(
    profile.translationDisplay,
    Boolean(snapshot.secondaryTranslationId)
  )
}

export function buildAudiencePayload(snapshot: OutputSnapshot): AudiencePayload {
  const profile = withNormalizedLayout(snapshot.outputs?.audience || DEFAULT_AUDIENCE_PROFILE)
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
    scriptureBackground: snapshot.scriptureBackground,
    scriptureBackgroundCustomColor: snapshot.scriptureBackgroundCustomColor,
    scriptureFont: snapshot.scriptureFont,
    scriptureLayout: snapshot.scriptureLayout,
    scriptureVerseLayout: snapshot.scriptureVerseLayout,
    churchLogoPath: snapshot.churchLogoPath,
    defaultPresentationFont: snapshot.defaultPresentationFont,
    translationDisplay: resolvedDisplay(snapshot, profile),
    profile,
    playback: snapshot.playback
  }
}

export function buildStagePayload(snapshot: OutputSnapshot): StagePayload {
  const profile = withNormalizedLayout(snapshot.outputs?.stage || DEFAULT_STAGE_PROFILE)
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
    scriptureFont: snapshot.scriptureFont,
    scriptureLayout: snapshot.scriptureLayout,
    translationDisplay: resolvedDisplay(snapshot, profile),
    profile,
    playback: snapshot.playback
  }
}

export function buildStreamPayload(snapshot: OutputSnapshot): StreamPayload {
  const profile = withNormalizedLayout(snapshot.outputs?.stream || DEFAULT_STREAM_PROFILE)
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
    scriptureFont: snapshot.scriptureFont,
    scriptureLayout: snapshot.scriptureLayout,
    translationDisplay: resolvedDisplay(snapshot, profile),
    profile,
    playback: snapshot.playback
  }
}
