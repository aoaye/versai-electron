import React, { useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { AudiencePayload, ProjectSlide } from '../../../../shared/types'
import { NeatGradientBg } from './NeatGradientBg'
import { isForegroundMediaPath, isNeatConfigName, parseSolidColorBackground } from './neatConfigs'
import { toLocalFileUrl } from '../../../../shared/utils'
import { classifyMediaPath, mediaPathsMatch } from '../../../../shared/mediaPath'
import { formatCountdownSeconds as formatTime } from '../../../../shared/timeFormat'
import { PublicLayers } from './PublicLayers'
import { resolveOutputLogoSrc } from '../../utils/outputBranding'
import { resolveTransitionDurationSec } from '../../utils/transitionDuration'
import { useMediaStore } from '../../stores/mediaStore'
import { useServiceFlowStore } from '../../stores/serviceFlowStore'
import { releaseMediaElement } from '../../utils/releaseMediaElement'
import { SlideStageContent } from './SlideStageContent'
import { OutputModeOverlays } from './OutputModeOverlays'
import { useMediaPlaybackFollower } from '../../hooks/useMediaPlaybackFollower'
import { useAudioRoutingMediaAttach } from '../../hooks/useAudioRoutingMediaAttach'
import { getSlideStageContentProps, shouldRenderSlideContent } from '../../utils/outputRenderGuards'

function getIsForegroundMedia(mediaPath?: string): boolean {
  if (!mediaPath) return false
  const { mediaList, recentUploads } = useMediaStore.getState()
  const fromLibrary = [...mediaList, ...recentUploads].find((m) =>
    mediaPathsMatch(m.filePath, mediaPath)
  )
  if (fromLibrary) {
    return isForegroundMediaPath(mediaPath, fromLibrary.mediaType)
  }
  const serviceItem = useServiceFlowStore
    .getState()
    .items.find((it) => mediaPathsMatch(it.filePath, mediaPath))
  if (serviceItem) {
    return isForegroundMediaPath(mediaPath, serviceItem.mediaType)
  }
  return isForegroundMediaPath(mediaPath)
}

function SlideVideoBackground({ bgPath }: { bgPath: string }): React.JSX.Element {
  const videoRef = React.useRef<HTMLVideoElement | null>(null)
  useEffect(() => {
    const el = videoRef.current
    return () => {
      releaseMediaElement(el)
    }
  }, [bgPath])
  return (
    <video
      key={bgPath}
      ref={videoRef}
      className="absolute inset-0 z-0 w-full h-full object-cover"
      src={toLocalFileUrl(bgPath)}
      autoPlay
      loop
      muted
      playsInline
    />
  )
}

export function LiveRenderer({
  payload,
  className = '',
  liveVideoRef,
  liveAudioRef,
  publicLayers = false,
  compact = false,
  muteProgramAudio = false,
  onMediaLoadedMetadata,
  onMediaTimeUpdate
}: {
  payload: AudiencePayload
  className?: string
  liveVideoRef?: React.RefObject<HTMLVideoElement | null>
  liveAudioRef?: React.RefObject<HTMLAudioElement | null>
  /** In-app miniature: size like Output Preview, not viewport-fullscreen vw units */
  publicLayers?: boolean
  compact?: boolean
  /** Audience / secondary windows: silence HTML media; operator interface owns program audio. */
  muteProgramAudio?: boolean
  onMediaTimeUpdate?: (e: React.SyntheticEvent<HTMLVideoElement | HTMLAudioElement>) => void
  onMediaLoadedMetadata?: (e: React.SyntheticEvent<HTMLVideoElement | HTMLAudioElement>) => void
}): React.JSX.Element {
  const {
    isBlackout,
    isLogoOnly,
    isClear,
    activeLiveSlide,
    liveOutputText,
    isLiveScripture,
    liveBackgroundMedia,
    isTimerActive,
    countdownTimeLeft,
    defaultTransition,
    defaultTransitionDuration,
    churchLogoPath,
    defaultPresentationFont,
    playback,
    template
  } = payload

  const activeLiveTransition = activeLiveSlide?.transition || defaultTransition
  const durationSec = resolveTransitionDurationSec(
    activeLiveSlide,
    defaultTransition,
    defaultTransitionDuration
  )
  const animMode =
    activeLiveTransition === 'dissolve' || activeLiveTransition === 'fade' ? 'sync' : 'wait'
  const logoSrc = resolveOutputLogoSrc(churchLogoPath)

  useMediaPlaybackFollower(liveVideoRef ?? { current: null }, playback, { muteProgramAudio })
  useMediaPlaybackFollower(liveAudioRef ?? { current: null }, playback, { muteProgramAudio })
  useAudioRoutingMediaAttach(liveVideoRef, liveBackgroundMedia)
  useAudioRoutingMediaAttach(liveAudioRef, liveBackgroundMedia)

  // Release live follower decoders on path clear/change / unmount (covers output windows) (VRS-068)
  useEffect(() => {
    const video = liveVideoRef?.current ?? null
    const audio = liveAudioRef?.current ?? null
    return () => {
      releaseMediaElement(video)
      releaseMediaElement(audio)
    }
  }, [liveBackgroundMedia, liveVideoRef, liveAudioRef])

  const renderBackground = (
    slide?: ProjectSlide,
    neatBg?: string,
    isScripture?: boolean
  ): React.ReactNode => {
    const profileBgMode = payload.profile?.backgroundMode
    if (isClear && !neatBg && !slide?.backgroundImage)
      return <div className="absolute inset-0 bg-black" />
    if (profileBgMode === 'transparent') {
      return null
    }
    if (profileBgMode === 'black') {
      return <div className="absolute inset-0 z-0 bg-black" />
    }
    if (profileBgMode === 'chroma') {
      return <div className="absolute inset-0 z-0 bg-[#00ff00]" />
    }
    if (profileBgMode === 'custom') {
      return (
        <div
          className="absolute inset-0 z-0"
          style={{ backgroundColor: payload.profile?.customBackgroundColor || '#000000' }}
        />
      )
    }

    if (slide) {
      if (slide.backgroundType === 'color') {
        return (
          <div
            className="absolute inset-0 z-0"
            style={{ backgroundColor: slide.backgroundColor || '#000000' }}
          />
        )
      }
      if (
        (slide.backgroundType === 'image' || slide.backgroundType === 'video') &&
        slide.backgroundImage
      ) {
        const bgPath = slide.backgroundImage.replace(/\\/g, '/')
        const isVideo = classifyMediaPath(bgPath) === 'video'
        if (isVideo) {
          return <SlideVideoBackground bgPath={bgPath} />
        }
        return (
          <div
            className="absolute inset-0 z-0 bg-center bg-cover"
            style={{
              backgroundImage: `url(${toLocalFileUrl(bgPath)})`
            }}
          />
        )
      }
    }

    if (isScripture) {
      const bg = template.background
      if (bg.mode === 'green') {
        return <div className="absolute inset-0 z-0 bg-[#00ff00]" />
      }
      if (bg.mode === 'black') {
        return <div className="absolute inset-0 z-0 bg-black" />
      }
      if (bg.mode === 'custom') {
        return (
          <div
            className="absolute inset-0 z-0"
            style={{ backgroundColor: bg.color || '#1e293b' }}
          />
        )
      }
    }

    if (neatBg) {
      const solidColor = parseSolidColorBackground(neatBg)
      if (solidColor) {
        return <div className="absolute inset-0 z-0" style={{ backgroundColor: solidColor }} />
      }

      if (isNeatConfigName(neatBg)) {
        return <NeatGradientBg name={neatBg} type={compact ? 'preview' : 'live'} />
      }

      const normalizedPath = neatBg.replace(/\\/g, '/')
      const kind = classifyMediaPath(normalizedPath)
      const isVideo = kind === 'video'
      const isImage = kind === 'image'
      const isAudio = kind === 'audio'

      if (isVideo) {
        return (
          <video
            key={`live-${normalizedPath}`}
            ref={liveVideoRef}
            className="absolute inset-0 z-0 w-full h-full object-cover"
            src={toLocalFileUrl(normalizedPath)}
            loop={playback?.isLooping ?? true}
            muted={muteProgramAudio || (playback?.isMuted ?? false)}
            playsInline
            onLoadedMetadata={onMediaLoadedMetadata}
            onTimeUpdate={onMediaTimeUpdate}
            onEnded={onMediaTimeUpdate}
          />
        )
      }

      if (isAudio) {
        return (
          <audio
            key={`live-${normalizedPath}`}
            ref={liveAudioRef}
            src={toLocalFileUrl(normalizedPath)}
            loop={playback?.isLooping ?? true}
            muted={muteProgramAudio || (playback?.isMuted ?? false)}
            onLoadedMetadata={onMediaLoadedMetadata}
            onTimeUpdate={onMediaTimeUpdate}
            onEnded={onMediaTimeUpdate}
          />
        )
      }

      if (isImage) {
        return (
          <div
            key={`live-${normalizedPath}`}
            className="absolute inset-0 z-0 bg-center bg-cover animate-fade-in"
            style={{ backgroundImage: `url(${toLocalFileUrl(normalizedPath)})` }}
          />
        )
      }
    }

    return <div className="absolute inset-0 z-0 bg-black" />
  }

  const renderSlideContent = (
    slide?: ProjectSlide,
    textOverride?: string,
    isScriptureOverride?: boolean
  ): React.ReactNode => (
    <SlideStageContent
      {...getSlideStageContentProps({
        activeLiveSlide: slide,
        liveOutputText: textOverride,
        isLiveScripture: isScriptureOverride,
        translationDisplay: payload.translationDisplay,
        template,
        defaultPresentationFont,
        compact,
        playback: playback
          ? {
              isPlaying: playback.isPlaying,
              currentTime: playback.currentTime,
              isMuted: muteProgramAudio || playback.isMuted,
              isLooping: playback.isLooping
            }
          : undefined
      })}
    />
  )

  const showSlideContent =
    shouldRenderSlideContent({
      isBlackout,
      isLogoOnly,
      isClear,
      liveOutputText,
      activeLiveSlide
    }) && !getIsForegroundMedia(liveBackgroundMedia)

  return (
    <div
      style={{ containerType: 'size' }}
      className={`relative w-full h-full ${
        payload.profile?.backgroundMode === 'transparent' ? 'bg-transparent' : 'bg-black'
      } overflow-hidden flex items-center justify-center ${className}`}
    >
      {!isBlackout && renderBackground(activeLiveSlide, liveBackgroundMedia, isLiveScripture)}

      {publicLayers && !isBlackout && !isLogoOnly && !isClear && <PublicLayers />}
      {/* Output text / imported slide visuals */}
      {!isClear && (
        <AnimatePresence mode={animMode}>
          {!isBlackout && showSlideContent && (
            <motion.div
              key={activeLiveSlide?.id || liveOutputText || 'slide'}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: durationSec, ease: 'easeInOut' }}
              className="absolute inset-0 z-10 flex flex-col items-center justify-center select-text"
            >
              {renderSlideContent(activeLiveSlide, liveOutputText || undefined, isLiveScripture)}
            </motion.div>
          )}
        </AnimatePresence>
      )}

      <OutputModeOverlays isBlackout={isBlackout} isLogoOnly={isLogoOnly} logoSrc={logoSrc} />

      {!isBlackout && !isClear && isTimerActive && (
        <div className="absolute top-xs right-xs z-20 bg-black/55 backdrop-blur-xs text-white font-mono font-bold rounded-md border border-white/10 select-none text-[2cqw] px-[1cqw] py-[0.5cqw]">
          {formatTime(countdownTimeLeft)}
        </div>
      )}
    </div>
  )
}
