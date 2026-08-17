import type { ProjectSlide } from '../../../shared/types'
import { getPresentationFontClass } from './outputBranding'
import type { SlideStageContentProps } from '../components/workspace/SlideStageContent'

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
  scriptureLayout?: string
  scriptureFont?: string
  defaultPresentationFont?: string
  profile?: { layout?: string }
  compact?: boolean
}): SlideStageContentProps {
  const fontClass = payload.isLiveScripture
    ? getPresentationFontClass(payload.scriptureFont)
    : getPresentationFontClass(payload.defaultPresentationFont)

  return {
    slide: payload.activeLiveSlide ?? undefined,
    text: payload.liveOutputText || undefined,
    isScripture: payload.isLiveScripture,
    scriptureLayout: payload.scriptureLayout,
    fontClass,
    compact: payload.compact,
    profileLayout: payload.profile?.layout
  }
}
