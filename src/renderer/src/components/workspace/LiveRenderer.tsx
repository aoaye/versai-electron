import React, { useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { AudiencePayload, ProjectSlide } from '../../../../shared/types'
import { NeatGradientBg } from './NeatGradientBg'
import { toLocalFileUrl } from '../../../../shared/utils'
import versaiLogoWhite from '../../assets/logos/versai-white.png'

const NEAT_CONFIGS = {
  'Ambient Purple Motion': {
    colors: [
      { color: '#55048F', enabled: true },
      { color: '#970359', enabled: true },
      { color: '#000000', enabled: true },
      { color: '#000000', enabled: true },
      { color: '#440474', enabled: true },
      { color: '#D9007E', enabled: true }
    ],
    speed: 2.5,
    horizontalPressure: 3,
    verticalPressure: 4,
    waveFrequencyX: 2,
    waveFrequencyY: 3,
    waveAmplitude: 5,
    shadows: 1,
    highlights: 5,
    colorBrightness: 1,
    colorSaturation: 7,
    wireframe: false,
    colorBlending: 9,
    backgroundColor: '#003FFF',
    backgroundAlpha: 1,
    grainScale: 0,
    grainSparsity: 0,
    grainIntensity: 0,
    grainSpeed: 1,
    resolution: 1,
    flowDistortionA: 0,
    flowDistortionB: 0,
    flowScale: 1,
    flowEase: 0,
    flowEnabled: true,
    enableProceduralTexture: false
  },
  'Ethereal Cloud Slow': {
    colors: [
      { color: '#1E293B', enabled: true },
      { color: '#0F172A', enabled: true },
      { color: '#1E1B4B', enabled: true },
      { color: '#312E81', enabled: true },
      { color: '#38BDF8', enabled: true }
    ],
    speed: 1,
    horizontalPressure: 2,
    verticalPressure: 3,
    waveFrequencyX: 1,
    waveFrequencyY: 2,
    waveAmplitude: 3,
    shadows: 1,
    highlights: 3,
    colorBrightness: 0.8,
    colorSaturation: 5,
    wireframe: false,
    colorBlending: 7,
    backgroundColor: '#020617',
    backgroundAlpha: 1,
    grainScale: 0,
    grainSparsity: 0,
    grainIntensity: 0,
    grainSpeed: 0.5,
    resolution: 1,
    flowDistortionA: 0,
    flowDistortionB: 0,
    flowScale: 1,
    flowEase: 0,
    flowEnabled: true,
    enableProceduralTexture: false
  },
  'Golden Hour Flow': {
    colors: [
      { color: '#7C2D12', enabled: true },
      { color: '#451A03', enabled: true },
      { color: '#9A3412', enabled: true },
      { color: '#B45309', enabled: true },
      { color: '#F59E0B', enabled: true }
    ],
    speed: 1.5,
    horizontalPressure: 2.5,
    verticalPressure: 3.5,
    waveFrequencyX: 1.5,
    waveFrequencyY: 2.5,
    waveAmplitude: 3.5,
    shadows: 1,
    highlights: 3.5,
    colorBrightness: 0.9,
    colorSaturation: 6,
    wireframe: false,
    colorBlending: 7,
    backgroundColor: '#451A03',
    backgroundAlpha: 1,
    grainScale: 0,
    grainSparsity: 0,
    grainIntensity: 0,
    grainSpeed: 1,
    resolution: 1,
    flowDistortionA: 0,
    flowDistortionB: 0,
    flowScale: 1,
    flowEase: 0,
    flowEnabled: true,
    enableProceduralTexture: false
  }
}

function getIsForegroundMedia(mediaPath?: string): boolean {
  if (!mediaPath) return false
  const norm = mediaPath.replace(/\\/g, '/').toLowerCase()
  if (norm.includes('loop') || norm.includes('background')) {
    return false
  }
  const isAudio = /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(norm)
  const isVideo = /\.(mp4|webm|mov|avi)$/i.test(norm)
  const isImage = /\.(png|jpg|jpeg|gif|webp)$/i.test(norm)
  return isAudio || isVideo || isImage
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
  compact = false
}: {
  payload: AudiencePayload
  className?: string
  liveVideoRef?: React.RefObject<HTMLVideoElement | null>
  liveAudioRef?: React.RefObject<HTMLAudioElement | null>
  /** In-app miniature: size like Output Preview, not viewport-fullscreen vw units */
  compact?: boolean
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
    playback,
    profile
  } = payload

  const activeLiveTransition = activeLiveSlide?.transition || defaultTransition
  const rawDurationMs = activeLiveSlide?.transitionDuration ?? defaultTransitionDuration
  const transitionSec = rawDurationMs > 10 ? rawDurationMs / 1000 : rawDurationMs
  const durationSec = activeLiveTransition === 'cut' ? 0 : transitionSec
  const animMode =
    activeLiveTransition === 'dissolve' || activeLiveTransition === 'fade' ? 'sync' : 'wait'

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

  const getFontClass = (font?: string): string => {
    switch (font) {
      case 'serif':
        return 'font-serif'
      case 'mono':
        return 'font-mono'
      case 'outfit':
        return 'font-outfit'
      case 'playfair':
        return 'font-playfair'
      case 'sans':
      default:
        return 'font-sans'
    }
  }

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
      if (NEAT_CONFIGS[neatBg as keyof typeof NEAT_CONFIGS]) {
        return (
          <NeatGradientBg config={NEAT_CONFIGS[neatBg as keyof typeof NEAT_CONFIGS]} type="live" />
        )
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
    const text = textOverride ?? slide?.text ?? ''
    const layout = isScriptureOverride
      ? scriptureLayout
      : profile?.layout === 'lower-third'
        ? 'lower-third'
        : slide?.layout || 'text-only'
    const fontClass = isScriptureOverride ? getFontClass(scriptureFont) : 'font-sans'
    const hasImage = !!slide?.imagePath

    if (!text && !hasImage) return null

    if (isScriptureOverride) {
      if (layout === 'lower-third') {
        return (
          <div
            className={`absolute bottom-0 left-0 right-0 h-1/3 bg-gradient-to-t from-black/90 via-black/60 to-transparent flex flex-col justify-end z-10 ${compact ? 'p-xs' : 'p-[5vw]'}`}
          >
            <h1
              className={`font-bold text-white text-center leading-tight drop-shadow-md ${fontClass} ${compact ? 'text-[9px]' : 'text-[4vw]'}`}
            >
              {text}
            </h1>
          </div>
        )
      }
      return (
        <div
          className={`flex-1 flex flex-col items-center justify-center z-10 w-full h-full ${compact ? 'p-xs' : 'p-[5vw]'}`}
        >
          <h1
            className={`font-bold text-white text-center leading-tight drop-shadow-md ${fontClass} ${compact ? 'text-[10px]' : 'text-[5vw]'}`}
          >
            {text}
          </h1>
        </div>
      )
    }

    switch (layout) {
      case 'text-only':
        return (
          <div
            className={`flex-1 flex items-center justify-center z-10 ${compact ? 'p-xs' : 'p-[5vw]'}`}
          >
            <h1
              className={`font-bold text-white text-center leading-tight drop-shadow-md ${fontClass} ${compact ? 'text-[10px]' : 'text-[5vw]'}`}
            >
              {text}
            </h1>
          </div>
        )
      case 'image-only':
        return slide?.imagePath ? (
          <div
            className="absolute inset-0 z-10 bg-contain bg-center bg-no-repeat"
            style={{ backgroundImage: `url(${toLocalFileUrl(slide.imagePath)})` }}
          />
        ) : null
      case 'split-horizontal':
        return (
          <div className="flex flex-row w-full h-full z-10">
            <div
              className={`flex-1 flex items-center justify-center ${compact ? 'p-xs' : 'p-[4vw]'}`}
            >
              <h1
                className={`font-bold text-white leading-tight drop-shadow-md ${fontClass} ${compact ? 'text-[9px]' : 'text-[4vw]'}`}
              >
                {text}
              </h1>
            </div>
            {slide?.imagePath && (
              <div
                className="flex-1 bg-cover bg-center"
                style={{ backgroundImage: `url(${toLocalFileUrl(slide.imagePath)})` }}
              />
            )}
          </div>
        )
      case 'split-vertical':
        return (
          <div className="flex flex-col w-full h-full z-10">
            {slide?.imagePath && (
              <div
                className="flex-1 bg-cover bg-center"
                style={{ backgroundImage: `url(${toLocalFileUrl(slide.imagePath)})` }}
              />
            )}
            <div
              className={`flex-1 flex items-center justify-center bg-black/40 backdrop-blur-sm ${compact ? 'p-xs' : 'p-[4vw]'}`}
            >
              <h1
                className={`font-bold text-white leading-tight drop-shadow-md ${fontClass} ${compact ? 'text-[9px]' : 'text-[4vw]'}`}
              >
                {text}
              </h1>
            </div>
          </div>
        )
      case 'lower-third':
        return (
          <div className="absolute inset-0 z-10 flex flex-col justify-end">
            {slide?.imagePath && (
              <div
                className="absolute inset-0 bg-cover bg-center -z-10"
                style={{ backgroundImage: `url(${toLocalFileUrl(slide.imagePath)})` }}
              />
            )}
            <div
              className={`w-full bg-gradient-to-t from-black/90 via-black/70 to-transparent ${compact ? 'p-xs pt-sm' : 'p-[4vw] pt-[8vw]'}`}
            >
              <h1
                className={`font-bold text-white leading-tight drop-shadow-md ${fontClass} ${compact ? 'text-[9px]' : 'text-[4vw]'}`}
              >
                {text}
              </h1>
            </div>
          </div>
        )
      default:
        return null
    }
  }

  return (
    <div
      className={`relative w-full h-full bg-black overflow-hidden flex items-center justify-center ${className}`}
    >
      {!isBlackout && renderBackground(activeLiveSlide, liveBackgroundMedia, isLiveScripture)}

      {/* Output text */}
      <AnimatePresence mode={animMode}>
        {!isBlackout &&
          !isLogoOnly &&
          !isClear &&
          liveOutputText &&
          !getIsForegroundMedia(liveBackgroundMedia) && (
            <motion.div
              key={liveOutputText}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: durationSec, ease: 'easeInOut' }}
              className="absolute inset-0 z-10 flex flex-col items-center justify-center select-text"
            >
              {renderSlideContent(activeLiveSlide, liveOutputText, isLiveScripture)}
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
              src={versaiLogoWhite}
              alt="VersAI Logo"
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
