import type {
  AppSettings,
  AudiencePayload,
  OutputProfile,
  ProjectSlide,
  StagePayload,
  StreamPayload
} from '../../../shared/types'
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
  currentTime: Date
}

function activeSlide(snapshot: OutputSnapshot): ProjectSlide | undefined {
  return snapshot.liveSlides.find((slide) => slide.id === snapshot.liveSlideId)
}

function isLiveScripture(liveSlideId: string): boolean {
  return !!liveSlideId?.startsWith('scripture-')
}

const DEFAULT_AUDIENCE_PROFILE: OutputProfile = {
  id: 'audience',
  layout: 'full',
  backgroundMode: 'theme'
}

const DEFAULT_STAGE_PROFILE: OutputProfile = {
  id: 'stage',
  layout: 'full',
  backgroundMode: 'black'
}

const DEFAULT_STREAM_PROFILE: OutputProfile = {
  id: 'stream',
  layout: 'lower-third',
  backgroundMode: 'black'
}

function withNormalizedLayout(profile: OutputProfile): OutputProfile {
  return { ...profile, layout: normalizeOutputLayout(profile.layout) }
}

export function buildAudiencePayload(snapshot: OutputSnapshot): AudiencePayload {
  return {
    isBlackout: snapshot.isBlackout,
    isLogoOnly: snapshot.isLogoOnly,
    isClear: snapshot.isClear,
    activeLiveSlide: activeSlide(snapshot),
    liveOutputText: snapshot.liveOutputText,
    isLiveScripture: isLiveScripture(snapshot.liveSlideId),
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
    profile: withNormalizedLayout(snapshot.outputs?.audience || DEFAULT_AUDIENCE_PROFILE),
    playback: snapshot.playback
  }
}

export function buildStagePayload(snapshot: OutputSnapshot): StagePayload {
  return {
    isBlackout: snapshot.isBlackout,
    isLogoOnly: snapshot.isLogoOnly,
    isClear: snapshot.isClear,
    activeLiveSlide: activeSlide(snapshot),
    liveOutputText: snapshot.liveOutputText,
    isLiveScripture: isLiveScripture(snapshot.liveSlideId),
    isTimerActive: snapshot.isTimerActive,
    countdownTimeLeft: snapshot.countdownTimeLeft,
    currentTime: snapshot.currentTime,
    churchLogoPath: snapshot.churchLogoPath,
    defaultPresentationFont: snapshot.defaultPresentationFont,
    scriptureFont: snapshot.scriptureFont,
    scriptureLayout: snapshot.scriptureLayout,
    profile: withNormalizedLayout(snapshot.outputs?.stage || DEFAULT_STAGE_PROFILE),
    playback: snapshot.playback
  }
}

export function buildStreamPayload(snapshot: OutputSnapshot): StreamPayload {
  return {
    isBlackout: snapshot.isBlackout,
    isLogoOnly: snapshot.isLogoOnly,
    isClear: snapshot.isClear,
    activeLiveSlide: activeSlide(snapshot),
    liveOutputText: snapshot.liveOutputText,
    isLiveScripture: isLiveScripture(snapshot.liveSlideId),
    liveBackgroundMedia: snapshot.liveBackgroundMedia,
    isTimerActive: snapshot.isTimerActive,
    countdownTimeLeft: snapshot.countdownTimeLeft,
    churchLogoPath: snapshot.churchLogoPath,
    defaultPresentationFont: snapshot.defaultPresentationFont,
    scriptureFont: snapshot.scriptureFont,
    scriptureLayout: snapshot.scriptureLayout,
    profile: withNormalizedLayout(snapshot.outputs?.stream || DEFAULT_STREAM_PROFILE),
    playback: snapshot.playback
  }
}
