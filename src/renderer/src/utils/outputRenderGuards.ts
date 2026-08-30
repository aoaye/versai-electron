import type { ProjectSlide, DisplayTemplate } from '../../../shared/types'
import { isScriptureSlide } from '../../../shared/scriptureSlide'
import { getPresentationFontClass } from './outputBranding'
import type { SlideStageContentProps } from '../components/workspace/SlideStageContent'

export function isLiveScriptureSlide(
  activeLiveSlide?: ProjectSlide | null,
  liveSlideId?: string,
  liveSlides?: ProjectSlide[]
): boolean {
  if (isScriptureSlide(activeLiveSlide)) return true
  if (!liveSlideId) return false
  const slide = liveSlides?.find((entry) => entry.id === liveSlideId)
  return isScriptureSlide(slide)
}

export function hasSlideVisualContent(
  liveOutputText: string | undefined,
  activeLiveSlide?: ProjectSlide | null
): boolean {
  return (
    !!liveOutputText ||
    !!(
      activeLiveSlide &&
      (activeLiveSlide.text ||
        activeLiveSlide.imagePath ||
        activeLiveSlide.backgroundImage ||
        (activeLiveSlide.elements && activeLiveSlide.elements.length > 0))
    )
  )
}

/** Whether slide compositor output should render (clear/blackout/logo suppress content). */
export function shouldRenderSlideContent(args: {
  isBlackout: boolean
  isLogoOnly: boolean
  isClear: boolean
  liveOutputText?: string
  activeLiveSlide?: ProjectSlide | null
}): boolean {
  if (args.isBlackout || args.isLogoOnly || args.isClear) return false
  return hasSlideVisualContent(args.liveOutputText, args.activeLiveSlide)
}

export function getSlideStageContentProps(payload: {
  activeLiveSlide?: ProjectSlide | null
  liveOutputText?: string
  isLiveScripture?: boolean
  translationDisplay?: SlideStageContentProps['translationDisplay']
  template?: DisplayTemplate
  defaultPresentationFont?: string
  compact?: boolean
  playback?: SlideStageContentProps['playback']
}): SlideStageContentProps {
  const isScripture =
    payload.isLiveScripture ?? isScriptureSlide(payload.activeLiveSlide ?? undefined)

  const bodyFont = payload.template?.regions.find((r) => r.role === 'body')?.textStyle?.fontFamily
  const fontClass = isScripture
    ? getPresentationFontClass(bodyFont ?? payload.defaultPresentationFont)
    : getPresentationFontClass(payload.defaultPresentationFont)

  return {
    slide: payload.activeLiveSlide ?? undefined,
    text: payload.liveOutputText || undefined,
    isScripture,
    translationDisplay: payload.translationDisplay ?? 'primary',
    template: payload.template,
    fontClass,
    compact: payload.compact,
    ...(payload.playback
      ? {
          playback: {
            isPlaying: payload.playback.isPlaying,
            currentTime: payload.playback.currentTime,
            isMuted: payload.playback.isMuted,
            isLooping: payload.playback.isLooping
          }
        }
      : {})
  }
}
