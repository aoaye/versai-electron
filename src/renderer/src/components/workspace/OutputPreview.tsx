import React from 'react'
import { useOutputStore, usePresentationStore, useMediaStore, useSettingsStore } from '../../stores'
import { Play, Pause, Repeat, SpeakerSimpleHigh, SpeakerSimpleSlash } from '@phosphor-icons/react'
import { NeatGradientBg } from './NeatGradientBg'
import { Slide } from './SlideEditor'
import { motion, AnimatePresence } from 'framer-motion'
import { MediaInfo } from '../../../../shared/types'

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
    waveAmplitude: 4,
    shadows: 1,
    highlights: 4,
    colorBrightness: 0.9,
    colorSaturation: 6,
    wireframe: false,
    colorBlending: 8,
    backgroundColor: '#0c0a09',
    backgroundAlpha: 1,
    grainScale: 0,
    grainSparsity: 0,
    grainIntensity: 0,
    grainSpeed: 0.7,
    resolution: 1,
    flowDistortionA: 0,
    flowDistortionB: 0,
    flowScale: 1,
    flowEase: 0,
    flowEnabled: true,
    enableProceduralTexture: false
  },
  'Deep Forest Aurora': {
    colors: [
      { color: '#064E3B', enabled: true },
      { color: '#022C22', enabled: true },
      { color: '#0F766E', enabled: true },
      { color: '#115E59', enabled: true },
      { color: '#34D399', enabled: true }
    ],
    speed: 1.2,
    horizontalPressure: 2.2,
    verticalPressure: 3.2,
    waveFrequencyX: 1.2,
    waveFrequencyY: 2.2,
    waveAmplitude: 3.5,
    shadows: 1,
    highlights: 3.5,
    colorBrightness: 0.85,
    colorSaturation: 5.5,
    wireframe: false,
    colorBlending: 7.5,
    backgroundColor: '#022c22',
    backgroundAlpha: 1,
    grainScale: 0,
    grainSparsity: 0,
    grainIntensity: 0,
    grainSpeed: 0.6,
    resolution: 1,
    flowDistortionA: 0,
    flowDistortionB: 0,
    flowScale: 1,
    flowEase: 0,
    flowEnabled: true,
    enableProceduralTexture: false
  }
}

const formatTime = (seconds: number): string => {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
}

export const OutputPreview: React.FC = () => {
  const { isBlackout, isLogoOnly, isClear, liveOutputText } = useOutputStore()
  const {
    slides,
    activeSlideId,
    liveSlides,
    liveSlideId,
    countdownTimeLeft,
    isTimerActive,
    goLive
  } = usePresentationStore()
  const { previewBackgroundMedia, liveBackgroundMedia, mediaList, recentUploads } = useMediaStore()

  // Video playback states
  const liveVideoRef = React.useRef<HTMLVideoElement>(null)
  const [isPlaying, setIsPlaying] = React.useState(true)
  const [currentTime, setCurrentTime] = React.useState(0)
  const [duration, setDuration] = React.useState(0)
  const [isMuted, setIsMuted] = React.useState(true)
  const [isLooping, setIsLooping] = React.useState(true)

  const getMediaInfoByPath = (path: string): MediaInfo | null => {
    if (!path) return null
    const norm = path.replace(/\\/g, '/').toLowerCase()
    return (
      [...mediaList, ...recentUploads].find(
        (m) => m.filePath.replace(/\\/g, '/').toLowerCase() === norm
      ) || null
    )
  }

  // Sync state if live background changes
  React.useEffect(() => {
    if (liveVideoRef.current) {
      setIsPlaying(!liveVideoRef.current.paused)
      setIsMuted(liveVideoRef.current.muted)
      setIsLooping(liveVideoRef.current.loop)
      setCurrentTime(liveVideoRef.current.currentTime)
      setDuration(liveVideoRef.current.duration || 0)
    }
  }, [liveBackgroundMedia])

  const handleTimeUpdate = (): void => {
    if (liveVideoRef.current) {
      setCurrentTime(liveVideoRef.current.currentTime)
    }
  }

  const handleDurationChange = (): void => {
    if (liveVideoRef.current) {
      setDuration(liveVideoRef.current.duration || 0)
    }
  }

  const handleVolumeChange = (): void => {
    if (liveVideoRef.current) {
      setIsMuted(liveVideoRef.current.muted)
    }
  }

  const handleLoadedMetadata = (e: React.SyntheticEvent<HTMLVideoElement>): void => {
    const videoEl = e.currentTarget
    if (videoEl) {
      const srcAttr = videoEl.getAttribute('src') || ''
      const filePath = srcAttr.replace(/^file:\/\/\//, '').replace(/^file:\/\//, '')
      const mediaItem = getMediaInfoByPath(filePath)

      if (mediaItem) {
        // Mute by default only for loops (backgrounds), unmute for videos
        const defaultMute = mediaItem.mediaType === 'background'
        videoEl.muted = defaultMute
        setIsMuted(defaultMute)

        const defaultLoop = mediaItem.loop !== null ? !!mediaItem.loop : true
        videoEl.loop = defaultLoop
        setIsLooping(defaultLoop)
      } else {
        // Fallback default
        videoEl.muted = true
        setIsMuted(true)
        videoEl.loop = true
        setIsLooping(true)
      }

      setDuration(videoEl.duration || 0)
    }
  }

  const handlePlayPause = (e: React.MouseEvent): void => {
    e.stopPropagation()
    if (liveVideoRef.current) {
      if (liveVideoRef.current.paused) {
        liveVideoRef.current.play().catch(console.error)
        setIsPlaying(true)
      } else {
        liveVideoRef.current.pause()
        setIsPlaying(false)
      }
    }
  }

  const handleMuteToggle = (e: React.MouseEvent): void => {
    e.stopPropagation()
    if (liveVideoRef.current) {
      const nextMuted = !liveVideoRef.current.muted
      liveVideoRef.current.muted = nextMuted
      setIsMuted(nextMuted)
    }
  }

  const handleLoopToggle = (e: React.MouseEvent): void => {
    e.stopPropagation()
    if (liveVideoRef.current) {
      const nextLoop = !liveVideoRef.current.loop
      liveVideoRef.current.loop = nextLoop
      setIsLooping(nextLoop)
    }
  }

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>): void => {
    if (liveVideoRef.current) {
      const val = parseFloat(e.target.value)
      liveVideoRef.current.currentTime = val
      setCurrentTime(val)
    }
  }

  const {
    defaultTransition,
    defaultTransitionDuration,
    scriptureFont,
    scriptureLayout,
    scriptureBackground,
    scriptureBackgroundCustomColor
  } = useSettingsStore()

  const isPreviewScripture = activeSlideId?.startsWith('scripture-')
  const isLiveScripture = liveSlideId?.startsWith('scripture-')

  const getFontClass = (font: string): string => {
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

  // Derive border/ring class based on active output mode
  const liveRingClass = isBlackout
    ? 'border-status-recording/40 ring-1 ring-status-recording/20'
    : isLogoOnly
      ? 'border-action-accent/40 ring-1 ring-action-accent/20'
      : isClear
        ? 'border-status-warning/40 ring-1 ring-status-warning/20'
        : 'border-status-live/40 ring-1 ring-status-live/20'

  const liveDotClass = isBlackout
    ? 'bg-status-recording'
    : isLogoOnly
      ? 'bg-action-accent'
      : isClear
        ? 'bg-status-warning'
        : 'bg-status-live animate-pulse'

  const activePreviewSlide = slides.find((slide) => slide.id === activeSlideId)
  const activeLiveSlide = liveSlides.find((slide) => slide.id === liveSlideId)
  const activePreviewText = activePreviewSlide?.text || ''

  const activeLiveTransition = activeLiveSlide?.transition || defaultTransition
  const durationSec = activeLiveTransition === 'cut' ? 0 : defaultTransitionDuration / 1000
  const animMode =
    activeLiveTransition === 'dissolve' || activeLiveTransition === 'fade' ? 'sync' : 'wait'

  const handleGoLive = (): void => {
    goLive()
  }

  // Helper to render backgrounds (custom color/image, scripture, or neat loops)
  const renderBackground = (
    slide?: Slide,
    neatBg?: string,
    isScripture?: boolean,
    type: 'preview' | 'live' = 'preview'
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
      if (slide.backgroundType === 'image' && slide.backgroundImage) {
        return (
          <div
            className="absolute inset-0 z-0 bg-center bg-cover"
            style={{
              backgroundImage: `url(file:///${slide.backgroundImage.replace(/\\/g, '/')})`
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
          <NeatGradientBg config={NEAT_CONFIGS[neatBg as keyof typeof NEAT_CONFIGS]} type={type} />
        )
      }

      const normalizedPath = neatBg.replace(/\\/g, '/')
      const isVideo = /\.(mp4|webm|mov|ogg)$/i.test(normalizedPath)
      const isImage = /\.(png|jpg|jpeg|gif|webp|bmp)$/i.test(normalizedPath)

      if (isVideo) {
        const mediaItem = getMediaInfoByPath(normalizedPath)
        const preloadVal = mediaItem?.preload || 'auto'

        return (
          <video
            key={normalizedPath}
            ref={type === 'live' ? liveVideoRef : undefined}
            className="absolute inset-0 z-0 w-full h-full object-cover"
            src={`file:///${normalizedPath}`}
            autoPlay
            loop={type === 'preview' ? true : isLooping}
            muted={type === 'preview' ? true : isMuted}
            preload={preloadVal}
            playsInline
            onTimeUpdate={type === 'live' ? handleTimeUpdate : undefined}
            onDurationChange={type === 'live' ? handleDurationChange : undefined}
            onVolumeChange={type === 'live' ? handleVolumeChange : undefined}
            onLoadedMetadata={type === 'live' ? handleLoadedMetadata : undefined}
          />
        )
      }

      if (isImage) {
        return (
          <div
            className="absolute inset-0 z-0 bg-center bg-cover"
            style={{
              backgroundImage: `url(file:///${normalizedPath})`
            }}
          />
        )
      }
    }

    return null
  }

  // Helper to render layout content (split, lower third, full image, centered text)
  const renderSlideContent = (
    slide?: Slide,
    fallbackText?: string,
    isScripture?: boolean
  ): React.ReactNode => {
    const text = slide ? slide.text : fallbackText || ''

    if (isScripture && scriptureLayout === 'lower-third') {
      const parts = text.split('\n\n')
      const ref = parts[0] || ''
      const body = parts.slice(1).join('\n\n') || ''
      return (
        <div
          className={`absolute bottom-xs left-xs right-xs z-10 flex flex-col items-center bg-black/75 backdrop-blur-xs p-xs rounded border border-white/10 text-center ${getFontClass(scriptureFont)}`}
        >
          <span className="text-[6px] tracking-wider uppercase text-action-primary font-bold leading-none">
            {ref}
          </span>
          <span className="text-[9px] text-white font-semibold leading-normal mt-[1px] max-w-[90%]">
            {body}
          </span>
        </div>
      )
    }

    if (!slide) {
      return (
        <span
          className={`relative z-10 text-white text-[10px] font-bold drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)] leading-normal whitespace-pre-line px-xs text-center ${isScripture ? getFontClass(scriptureFont) : 'font-sans'}`}
        >
          {text || 'No Slide Selected'}
        </span>
      )
    }

    switch (slide.layout) {
      case 'image-only':
        return slide.imagePath ? (
          <img
            src={`file:///${slide.imagePath.replace(/\\/g, '/')}`}
            alt="Slide graphic"
            className="absolute inset-0 z-10 h-full w-full object-contain p-xs pointer-events-none"
          />
        ) : (
          <span className="relative z-10 text-white/50 text-[8px] font-semibold">
            No Image Selected
          </span>
        )

      case 'split-horizontal':
        return (
          <div className="absolute inset-0 z-10 p-xs flex flex-row items-center gap-xs">
            <div className="flex-1 text-white text-[9px] font-semibold leading-tight whitespace-pre-line text-left break-all select-text">
              {text}
            </div>
            <div className="w-[45%] h-full flex items-center justify-center">
              {slide.imagePath ? (
                <img
                  src={`file:///${slide.imagePath.replace(/\\/g, '/')}`}
                  alt="Slide graphic"
                  className="max-h-[90%] max-w-full object-contain pointer-events-none"
                />
              ) : (
                <div className="h-full w-full border border-dashed border-white/15 rounded flex items-center justify-center text-[7px] text-white/20">
                  No Image
                </div>
              )}
            </div>
          </div>
        )

      case 'split-vertical':
        return (
          <div className="absolute inset-0 z-10 p-xs flex flex-col items-center gap-2xs">
            <div className="flex-1 text-white text-[9px] font-semibold leading-tight whitespace-pre-line text-center break-all select-text pt-xs">
              {text}
            </div>
            <div className="w-full h-[55%] flex items-center justify-center pb-2xs">
              {slide.imagePath ? (
                <img
                  src={`file:///${slide.imagePath.replace(/\\/g, '/')}`}
                  alt="Slide graphic"
                  className="max-h-full max-w-[95%] object-contain pointer-events-none"
                />
              ) : (
                <div className="h-full w-[90%] border border-dashed border-white/15 rounded flex items-center justify-center text-[7px] text-white/20">
                  No Image
                </div>
              )}
            </div>
          </div>
        )

      case 'lower-third':
        return (
          <div className="absolute bottom-xs left-xs right-xs z-10 bg-black/75 backdrop-blur-xs p-xs rounded border border-white/10 text-center flex flex-col items-center">
            <span className="text-white text-[8px] font-semibold leading-normal max-w-[90%] select-text">
              {text}
            </span>
          </div>
        )

      case 'text-only':
      default:
        return (
          <span className="relative z-10 text-white text-[10px] font-bold drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)] leading-normal whitespace-pre-line text-center px-xs select-text break-all">
            {text}
          </span>
        )
    }
  }

  const liveBackgroundNormalized = liveBackgroundMedia?.replace(/\\/g, '/') || ''
  const isLiveVideoActive =
    !isBlackout && liveBackgroundMedia && /\.(mp4|webm|mov|ogg)$/i.test(liveBackgroundNormalized)

  return (
    <div className="flex flex-col h-full bg-background select-none animate-fade-in">
      <div className="flex-1 p-md flex flex-col items-center justify-start bg-background-secondary/40 gap-md overflow-y-auto min-h-0">
        {/* Top: Preview Display */}
        <div className="w-full flex flex-col items-center shrink-0">
          <div className="w-full text-center mb-2xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
              Preview
            </span>
          </div>
          <div className="w-full max-w-[260px] aspect-video bg-black border border-border rounded-md relative flex items-center justify-center p-xs shadow-inner text-center overflow-hidden">
            {renderBackground(
              activePreviewSlide,
              previewBackgroundMedia,
              isPreviewScripture,
              'preview'
            )}
            {renderSlideContent(activePreviewSlide, activePreviewText, isPreviewScripture)}

            {isTimerActive && (
              <div className="absolute top-xs right-xs z-20 bg-black/55 backdrop-blur-xs text-white text-[7px] font-mono font-bold px-xs py-[2px] rounded-md border border-white/10 select-none">
                {formatTime(countdownTimeLeft)}
              </div>
            )}
            {/* Tag */}
            <div className="absolute bottom-[2px] left-[4px] text-[7px] text-text-muted/40 font-mono z-20">
              PREVIEW ONLY
            </div>
          </div>
        </div>

        {/* Center: Transition Action */}
        <div className="w-full flex justify-center shrink-0">
          <button
            onClick={handleGoLive}
            className="flex items-center gap-xs px-md py-xs bg-action-primary hover:bg-action-primary-hover active:bg-action-primary-active text-white text-[10px] font-bold rounded-md transition-all duration-fast shadow-md hover:shadow-lg active:scale-95 cursor-pointer border-0"
          >
            <Play size={12} weight="fill" />
            <span>Go Live</span>
          </button>
        </div>

        {/* Bottom: Live Display */}
        <div className="w-full flex flex-col items-center shrink-0">
          <div className="w-full text-center mb-2xs flex items-center justify-center gap-2xs">
            <span className={`h-1.5 w-1.5 rounded-full ${liveDotClass}`} />
            <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
              Live
            </span>
          </div>
          <div
            className={`w-full max-w-[260px] aspect-video bg-black border rounded-md relative flex items-center justify-center p-xs shadow-inner text-center overflow-hidden transition-all duration-fast ${liveRingClass}`}
          >
            {!isBlackout &&
              renderBackground(activeLiveSlide, liveBackgroundMedia, isLiveScripture, 'live')}

            {/* Output text */}
            <AnimatePresence mode={animMode}>
              {!isBlackout && !isLogoOnly && liveOutputText && (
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

            {/* Logo overlay — real VersAI wordmark */}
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
                >
                  <span className="text-[9px] text-text-muted/40 font-semibold uppercase tracking-wider">
                    Blackout Active
                  </span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Clear mode — blank live area indicator */}
            {isClear && !isBlackout && !isLogoOnly && (
              <span className="relative z-10 text-[9px] text-status-warning/40 font-semibold uppercase tracking-wider">
                Output Cleared
              </span>
            )}

            {!isBlackout && isTimerActive && (
              <div className="absolute top-xs right-xs z-20 bg-black/55 backdrop-blur-xs text-white text-[7px] font-mono font-bold px-xs py-[2px] rounded-md border border-white/10 select-none">
                {formatTime(countdownTimeLeft)}
              </div>
            )}

            {isLiveVideoActive && (
              <div className="absolute bottom-[10px] left-xs right-xs z-30 bg-black/85 backdrop-blur-xs px-sm py-[4px] flex items-center justify-between gap-xs text-white opacity-0 hover:opacity-100 transition-opacity duration-normal rounded border border-white/10">
                {/* Play/Pause */}
                <button
                  type="button"
                  onClick={handlePlayPause}
                  className="text-white hover:text-action-primary bg-transparent border-0 cursor-pointer p-0 flex items-center"
                >
                  {isPlaying ? <Pause size={10} weight="fill" /> : <Play size={10} weight="fill" />}
                </button>

                {/* Scrub range input */}
                <input
                  type="range"
                  min={0}
                  max={duration || 100}
                  value={currentTime}
                  onChange={handleSeek}
                  className="flex-1 h-[3px] rounded-lg appearance-none cursor-pointer bg-white/20 accent-action-primary focus:outline-none"
                  style={{
                    background: `linear-gradient(to right, var(--color-action-primary, #6366f1) 0%, var(--color-action-primary, #6366f1) ${duration ? (currentTime / duration) * 100 : 0}%, rgba(255,255,255,0.2) ${duration ? (currentTime / duration) * 100 : 0}%, rgba(255,255,255,0.2) 100%)`
                  }}
                />

                {/* Time Badge */}
                <span className="text-[7px] font-mono text-white/70 select-none">
                  {formatTime(Math.round(currentTime))}/{formatTime(Math.round(duration))}
                </span>

                {/* Mute Toggle */}
                <button
                  type="button"
                  onClick={handleMuteToggle}
                  className="text-white hover:text-action-primary bg-transparent border-0 cursor-pointer p-0 flex items-center"
                >
                  {isMuted ? (
                    <SpeakerSimpleSlash size={10} weight="bold" />
                  ) : (
                    <SpeakerSimpleHigh size={10} weight="bold" />
                  )}
                </button>

                {/* Loop Toggle */}
                <button
                  type="button"
                  onClick={handleLoopToggle}
                  className={`bg-transparent border-0 cursor-pointer p-0 flex items-center transition-colors duration-fast ${
                    isLooping ? 'text-action-primary' : 'text-white/40 hover:text-white'
                  }`}
                >
                  <Repeat size={10} weight="bold" />
                </button>
              </div>
            )}

            {/* Resolution tag */}
            <div className="absolute bottom-[2px] right-[4px] text-[7px] text-text-muted/40 font-mono z-20">
              1920x1080 (NDI)
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
