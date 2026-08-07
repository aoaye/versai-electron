import React, { useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { AudiencePayload, ProjectSlide } from '../../../../shared/types'
import { NeatGradientBg } from './NeatGradientBg'
import { isForegroundMediaPath, isNeatConfigName, parseSolidColorBackground } from './neatConfigs'
import { toLocalFileUrl } from '../../../../shared/utils'
import { getPresentationFontClass, resolveOutputLogoSrc } from '../../utils/outputBranding'
import { useMediaStore } from '../../stores/mediaStore'
import { useServiceFlowStore } from '../../stores/serviceFlowStore'
import { releaseMediaElement } from '../../utils/releaseMediaElement'
import { SlideStageContent } from './SlideStageContent'

function getIsForegroundMedia(mediaPath?: string): boolean {
  if (!mediaPath) return false
  const norm = mediaPath.replace(/\\/g, '/').toLowerCase()
  const { mediaList, recentUploads } = useMediaStore.getState()
  const fromLibrary = [...mediaList, ...recentUploads].find(
    (m) => m.filePath.replace(/\\/g, '/').toLowerCase() === norm
  )
  if (fromLibrary) {
    return isForegroundMediaPath(mediaPath, fromLibrary.mediaType)
  }
  const serviceItem = useServiceFlowStore
    .getState()
    .items.find((it) => it.filePath && it.filePath.replace(/\\/g, '/').toLowerCase() === norm)
  if (serviceItem) {
    return isForegroundMediaPath(mediaPath, serviceItem.mediaType)
  }
  return isForegroundMediaPath(mediaPath)
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

export function LiveRenderer({
  payload,
  className = '',
  liveVideoRef,
  liveAudioRef,
  compact = false,
  onMediaLoadedMetadata
}: {
  payload: AudiencePayload
  className?: string
  liveVideoRef?: React.RefObject<HTMLVideoElement | null>
  liveAudioRef?: React.RefObject<HTMLAudioElement | null>
  /** In-app miniature: size like Output Preview, not viewport-fullscreen vw units */
  compact?: boolean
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
    scriptureBackground,
    scriptureBackgroundCustomColor,
    scriptureFont,
    scriptureLayout,
    churchLogoPath,
    defaultPresentationFont,
    playback,
    profile
  } = payload

  const activeLiveTransition = activeLiveSlide?.transition || defaultTransition
  const rawDurationMs = activeLiveSlide?.transitionDuration ?? defaultTransitionDuration
  const transitionSec = rawDurationMs > 10 ? rawDurationMs / 1000 : rawDurationMs
  const durationSec = activeLiveTransition === 'cut' ? 0 : transitionSec
  const animMode =
    activeLiveTransition === 'dissolve' || activeLiveTransition === 'fade' ? 'sync' : 'wait'
  const logoSrc = resolveOutputLogoSrc(churchLogoPath)

  // Apply playback state via effects when the video/audio refs exist
  useEffect(() => {
    if (liveVideoRef?.current && playback) {
      if (playback.isPlaying) liveVideoRef.current.play().catch(() => {})
      else liveVideoRef.current.pause()

      // Update time if drift is > 0.5s to avoid constant jittering
      if (Math.abs(liveVideoRef.current.currentTime - playback.currentTime) > 0.5) {
        liveVideoRef.current.currentTime = playback.currentTime
      }
    }
  }, [playback, liveVideoRef])

  useEffect(() => {
    if (liveAudioRef?.current && playback) {
      if (playback.isPlaying) liveAudioRef.current.play().catch(() => {})
      else liveAudioRef.current.pause()

      if (Math.abs(liveAudioRef.current.currentTime - playback.currentTime) > 0.5) {
        liveAudioRef.current.currentTime = playback.currentTime
      }
    }
  }, [playback, liveAudioRef])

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
        const isVideo = /\.(mp4|webm|mov|ogg)$/i.test(bgPath)
        if (isVideo) {
          return (
            <video
              key={bgPath}
              className="absolute inset-0 z-0 w-full h-full object-cover"
              src={toLocalFileUrl(bgPath)}
              autoPlay
              loop
              muted
              playsInline
            />
          )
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
      if (scriptureBackground === 'green') {
        return <div className="absolute inset-0 z-0 bg-[#00ff00]" />
      }
      if (scriptureBackground === 'black') {
        return <div className="absolute inset-0 z-0 bg-black" />
      }
      if (scriptureBackground === 'custom') {
        return (
          <div
            className="absolute inset-0 z-0"
            style={{ backgroundColor: scriptureBackgroundCustomColor || '#1e293b' }}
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
        return <NeatGradientBg name={neatBg} type="live" />
      }

      const normalizedPath = neatBg.replace(/\\/g, '/')
      const isVideo = /\.(mp4|webm|mov|ogg)$/i.test(normalizedPath)
      const isImage = /\.(png|jpg|jpeg|gif|webp|bmp)$/i.test(normalizedPath)
      const isAudio = /\.(mp3|wav|ogg|m4a)$/i.test(normalizedPath)

      if (isVideo) {
        return (
          <video
            key={`live-${normalizedPath}`}
            ref={liveVideoRef}
            className="absolute inset-0 z-0 w-full h-full object-cover"
            src={toLocalFileUrl(normalizedPath)}
            loop={playback?.isLooping ?? true}
            muted={playback?.isMuted ?? false}
            playsInline
            onLoadedMetadata={onMediaLoadedMetadata}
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
            muted={playback?.isMuted ?? false}
            onLoadedMetadata={onMediaLoadedMetadata}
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
  ): React.ReactNode => {
    const fontClass = isScriptureOverride
      ? getPresentationFontClass(scriptureFont)
      : getPresentationFontClass(defaultPresentationFont)

    return (
      <SlideStageContent
        slide={slide}
        text={textOverride}
        isScripture={isScriptureOverride}
        scriptureLayout={scriptureLayout}
        fontClass={fontClass}
        compact={compact}
        profileLayout={profile?.layout}
      />
    )
  }

  const hasSlideVisual =
    !!liveOutputText ||
    !!(
      activeLiveSlide &&
      (activeLiveSlide.text ||
        activeLiveSlide.imagePath ||
        activeLiveSlide.backgroundImage ||
        (activeLiveSlide.elements && activeLiveSlide.elements.length > 0))
    )

  return (
    <div
      className={`relative w-full h-full bg-black overflow-hidden flex items-center justify-center ${className}`}
    >
      {!isBlackout && renderBackground(activeLiveSlide, liveBackgroundMedia, isLiveScripture)}

      {/* Output text / imported slide visuals */}
      <AnimatePresence mode={animMode}>
        {!isBlackout &&
          !isLogoOnly &&
          !isClear &&
          hasSlideVisual &&
          !getIsForegroundMedia(liveBackgroundMedia) && (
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

      {/* Logo overlay */}
      <AnimatePresence>
        {isLogoOnly && !isBlackout && (
          <motion.div
            key="logo-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3, ease: 'easeInOut' }}
            className="absolute inset-0 z-10 flex items-center justify-center bg-black"
          >
            <img
              src={logoSrc}
              alt="Logo"
              className="max-w-[70%] max-h-[60%] object-contain drop-shadow-[0_2px_12px_rgba(255,255,255,0.15)]"
              draggable={false}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Blackout overlay */}
      <AnimatePresence>
        {isBlackout && (
          <motion.div
            key="blackout-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeInOut' }}
            className="absolute inset-0 z-20 bg-black flex items-center justify-center"
          ></motion.div>
        )}
      </AnimatePresence>

      {!isBlackout && isTimerActive && (
        <div
          className={`absolute top-xs right-xs z-20 bg-black/55 backdrop-blur-xs text-white font-mono font-bold rounded-md border border-white/10 select-none ${
            compact ? 'text-[7px] px-xs py-[2px]' : 'text-[2vw] px-[1vw] py-[0.5vw]'
          }`}
        >
          {formatTime(countdownTimeLeft)}
        </div>
      )}
    </div>
  )
}
