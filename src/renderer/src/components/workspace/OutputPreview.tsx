import React from 'react'
import {
  useOutputStore,
  usePresentationStore,
  useMediaStore,
  useSettingsStore,
  useServiceFlowStore
} from '../../stores'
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

  // Live Video/Audio playback states
  const liveVideoRef = React.useRef<HTMLVideoElement>(null)
  const liveAudioRef = React.useRef<HTMLAudioElement>(null)
  const [isPlaying, setIsPlaying] = React.useState(true)
  const [currentTime, setCurrentTime] = React.useState(0)
  const [duration, setDuration] = React.useState(0)
  const [isMuted, setIsMuted] = React.useState(true)
  const [isLooping, setIsLooping] = React.useState(true)

  // Preview Video/Audio playback states
  const previewVideoRef = React.useRef<HTMLVideoElement>(null)
  const previewAudioRef = React.useRef<HTMLAudioElement>(null)
  const [isPreviewPlaying, setIsPreviewPlaying] = React.useState(true)
  const [previewCurrentTime, setPreviewCurrentTime] = React.useState(0)
  const [previewDuration, setPreviewDuration] = React.useState(0)
  const [isPreviewMuted, setIsPreviewMuted] = React.useState(true)
  const [isPreviewLooping, setIsPreviewLooping] = React.useState(true)

  const getMediaInfoByPath = (path: string): MediaInfo | null => {
    if (!path) return null
    const norm = path.replace(/\\/g, '/').toLowerCase()

    // Check DB uploads
    const dbItem = [...mediaList, ...recentUploads].find(
      (m) => m.filePath.replace(/\\/g, '/').toLowerCase() === norm
    )
    if (dbItem) return dbItem

    // Check service flow
    const serviceItems = useServiceFlowStore.getState().items
    const serviceItem = serviceItems.find(
      (it) => it.filePath && it.filePath.replace(/\\/g, '/').toLowerCase() === norm
    )
    if (serviceItem) {
      return {
        id: serviceItem.id,
        title: serviceItem.title,
        filePath: serviceItem.filePath || '',
        mediaType: serviceItem.mediaType || 'video',
        folderId: null,
        thumbnailPath: null,
        duration: null,
        width: null,
        height: null,
        loop: serviceItem.loop ? true : false,
        preload: serviceItem.preload || 'auto',
        createdAt: new Date(),
        updatedAt: new Date()
      }
    }

    return null
  }

  const getLiveActiveMediaElement = React.useCallback(():
    | HTMLVideoElement
    | HTMLAudioElement
    | null => {
    if (!liveBackgroundMedia) return null
    const norm = liveBackgroundMedia.replace(/\\/g, '/').toLowerCase()
    const isVideo = /\.(mp4|webm|mov|ogg)$/i.test(norm)
    const isAudio = /\.(mp3|wav|m4a|aac|flac)$/i.test(norm)
    if (isVideo) return liveVideoRef.current
    if (isAudio) return liveAudioRef.current
    return null
  }, [liveBackgroundMedia])

  const getPreviewActiveMediaElement = React.useCallback(():
    | HTMLVideoElement
    | HTMLAudioElement
    | null => {
    if (!previewBackgroundMedia) return null
    const norm = previewBackgroundMedia.replace(/\\/g, '/').toLowerCase()
    const isVideo = /\.(mp4|webm|mov|ogg)$/i.test(norm)
    const isAudio = /\.(mp3|wav|m4a|aac|flac)$/i.test(norm)
    if (isVideo) return previewVideoRef.current
    if (isAudio) return previewAudioRef.current
    return null
  }, [previewBackgroundMedia])

  const getIsForegroundMedia = (path: string | null): boolean => {
    if (!path) return false
    const mediaItem = getMediaInfoByPath(path)
    if (mediaItem) {
      return mediaItem.mediaType !== 'background'
    }
    const norm = path.replace(/\\/g, '/').toLowerCase()
    if (norm.includes('loop') || norm.includes('background')) {
      return false
    }
    const isAudio = /\.(mp3|wav|ogg|m4a)$/i.test(norm)
    const isVideo = /\.(mp4|webm|mov|avi)$/i.test(norm)
    const isImage = /\.(png|jpg|jpeg|gif|webp)$/i.test(norm)
    return isAudio || isVideo || isImage
  }

  // Sync Live state if live background changes
  React.useEffect(() => {
    const el = getLiveActiveMediaElement()
    if (el) {
      const timer = setTimeout(() => {
        setIsPlaying(!el.paused)
        setIsMuted(el.muted)
        setIsLooping(el.loop)
        setCurrentTime(el.currentTime)
        setDuration(el.duration || 0)
      }, 0)
      return () => clearTimeout(timer)
    }
    return undefined
  }, [liveBackgroundMedia, getLiveActiveMediaElement])

  // Sync Preview state if preview background changes
  React.useEffect(() => {
    const el = getPreviewActiveMediaElement()
    if (el) {
      const timer = setTimeout(() => {
        setIsPreviewPlaying(!el.paused)
        setIsPreviewMuted(el.muted)
        setIsPreviewLooping(el.loop)
        setPreviewCurrentTime(el.currentTime)
        setPreviewDuration(el.duration || 0)
      }, 0)
      return () => clearTimeout(timer)
    }
    return undefined
  }, [previewBackgroundMedia, getPreviewActiveMediaElement])

  // Live element callbacks
  const handleLiveTimeUpdate = (): void => {
    const el = getLiveActiveMediaElement()
    if (el) {
      setCurrentTime(el.currentTime)
    }
  }

  const handleLiveDurationChange = (): void => {
    const el = getLiveActiveMediaElement()
    if (el) {
      setDuration(el.duration || 0)
    }
  }

  const handleLiveVolumeChange = (): void => {
    const el = getLiveActiveMediaElement()
    if (el) {
      setIsMuted(el.muted)
    }
  }

  const handleLiveLoadedMetadata = (
    e: React.SyntheticEvent<HTMLVideoElement | HTMLAudioElement>
  ): void => {
    const el = e.currentTarget
    if (el) {
      const srcAttr = el.getAttribute('src') || ''
      const filePath = srcAttr
        .replace(/^local-file:\/\/\//, '')
        .replace(/^local-file:\/\//, '')
        .replace(/^file:\/\/\//, '')
        .replace(/^file:\/\//, '')
      const mediaItem = getMediaInfoByPath(filePath)

      if (mediaItem) {
        const defaultMute = mediaItem.mediaType === 'background'
        el.muted = defaultMute
        setIsMuted(defaultMute)

        const defaultLoop =
          mediaItem.loop !== null ? !!mediaItem.loop : mediaItem.mediaType === 'background'
        el.loop = defaultLoop
        setIsLooping(defaultLoop)
      } else {
        const isBg =
          filePath.toLowerCase().includes('loop') || filePath.toLowerCase().includes('background')
        el.muted = isBg
        setIsMuted(isBg)
        el.loop = isBg
        setIsLooping(isBg)
      }

      setDuration(el.duration || 0)
    }
  }

  const handleLivePlayPause = (e: React.MouseEvent): void => {
    e.stopPropagation()
    const el = getLiveActiveMediaElement()
    if (el) {
      if (el.paused) {
        el.play().catch(console.error)
        setIsPlaying(true)
      } else {
        el.pause()
        setIsPlaying(false)
      }
    }
  }

  const handleLiveMuteToggle = (e: React.MouseEvent): void => {
    e.stopPropagation()
    const el = getLiveActiveMediaElement()
    if (el) {
      const nextMuted = !el.muted
      el.muted = nextMuted
      setIsMuted(nextMuted)
    }
  }

  const handleLiveLoopToggle = (e: React.MouseEvent): void => {
    e.stopPropagation()
    const el = getLiveActiveMediaElement()
    if (el) {
      const nextLoop = !el.loop
      el.loop = nextLoop
      setIsLooping(nextLoop)
    }
  }

  const handleLiveSeek = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const el = getLiveActiveMediaElement()
    if (el) {
      const val = parseFloat(e.target.value)
      el.currentTime = val
      setCurrentTime(val)
    }
  }

  // Preview element callbacks
  const handlePreviewTimeUpdate = (): void => {
    const el = getPreviewActiveMediaElement()
    if (el) {
      setPreviewCurrentTime(el.currentTime)
    }
  }

  const handlePreviewDurationChange = (): void => {
    const el = getPreviewActiveMediaElement()
    if (el) {
      setPreviewDuration(el.duration || 0)
    }
  }

  const handlePreviewVolumeChange = (): void => {
    const el = getPreviewActiveMediaElement()
    if (el) {
      setIsPreviewMuted(el.muted)
    }
  }

  const handlePreviewLoadedMetadata = (
    e: React.SyntheticEvent<HTMLVideoElement | HTMLAudioElement>
  ): void => {
    const el = e.currentTarget
    if (el) {
      const srcAttr = el.getAttribute('src') || ''
      const filePath = srcAttr
        .replace(/^local-file:\/\/\//, '')
        .replace(/^local-file:\/\//, '')
        .replace(/^file:\/\/\//, '')
        .replace(/^file:\/\//, '')
      const mediaItem = getMediaInfoByPath(filePath)

      if (mediaItem) {
        // Preview is always muted to keep operator space quiet, but respect loop config
        el.muted = true
        setIsPreviewMuted(true)

        const defaultLoop =
          mediaItem.loop !== null ? !!mediaItem.loop : mediaItem.mediaType === 'background'
        el.loop = defaultLoop
        setIsPreviewLooping(defaultLoop)
      } else {
        el.muted = true
        setIsPreviewMuted(true)
        const isBg =
          filePath.toLowerCase().includes('loop') || filePath.toLowerCase().includes('background')
        el.loop = isBg
        setIsPreviewLooping(isBg)
      }

      setPreviewDuration(el.duration || 0)
    }
  }

  const handlePreviewPlayPause = (e: React.MouseEvent): void => {
    e.stopPropagation()
    const el = getPreviewActiveMediaElement()
    if (el) {
      if (el.paused) {
        el.play().catch(console.error)
        setIsPreviewPlaying(true)
      } else {
        el.pause()
        setIsPreviewPlaying(false)
      }
    }
  }

  const handlePreviewMuteToggle = (e: React.MouseEvent): void => {
    e.stopPropagation()
    const el = getPreviewActiveMediaElement()
    if (el) {
      const nextMuted = !el.muted
      el.muted = nextMuted
      setIsPreviewMuted(nextMuted)
    }
  }

  const handlePreviewLoopToggle = (e: React.MouseEvent): void => {
    e.stopPropagation()
    const el = getPreviewActiveMediaElement()
    if (el) {
      const nextLoop = !el.loop
      el.loop = nextLoop
      setIsPreviewLooping(nextLoop)
    }
  }

  const handlePreviewSeek = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const el = getPreviewActiveMediaElement()
    if (el) {
      const val = parseFloat(e.target.value)
      el.currentTime = val
      setPreviewCurrentTime(val)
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
              backgroundImage: `url(local-file:///${slide.backgroundImage.replace(/\\/g, '/')})`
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
      const isAudio = /\.(mp3|wav|ogg|m4a)$/i.test(normalizedPath)

      if (isVideo) {
        const mediaItem = getMediaInfoByPath(normalizedPath)
        const preloadVal = mediaItem?.preload || 'auto'

        return (
          <video
            key={normalizedPath}
            ref={type === 'live' ? liveVideoRef : previewVideoRef}
            className="absolute inset-0 z-0 w-full h-full object-cover"
            src={`local-file:///${normalizedPath}`}
            autoPlay
            loop={type === 'preview' ? isPreviewLooping : isLooping}
            muted={type === 'preview' ? isPreviewMuted : isMuted}
            preload={preloadVal}
            playsInline
            onTimeUpdate={type === 'live' ? handleLiveTimeUpdate : handlePreviewTimeUpdate}
            onDurationChange={
              type === 'live' ? handleLiveDurationChange : handlePreviewDurationChange
            }
            onVolumeChange={type === 'live' ? handleLiveVolumeChange : handlePreviewVolumeChange}
            onLoadedMetadata={
              type === 'live' ? handleLiveLoadedMetadata : handlePreviewLoadedMetadata
            }
          />
        )
      }

      if (isAudio) {
        return (
          <audio
            key={normalizedPath}
            ref={type === 'live' ? liveAudioRef : previewAudioRef}
            src={`local-file:///${normalizedPath}`}
            autoPlay
            loop={type === 'preview' ? isPreviewLooping : isLooping}
            muted={type === 'preview' ? isPreviewMuted : isMuted}
            onTimeUpdate={type === 'live' ? handleLiveTimeUpdate : handlePreviewTimeUpdate}
            onDurationChange={
              type === 'live' ? handleLiveDurationChange : handlePreviewDurationChange
            }
            onVolumeChange={type === 'live' ? handleLiveVolumeChange : handlePreviewVolumeChange}
            onLoadedMetadata={
              type === 'live' ? handleLiveLoadedMetadata : handlePreviewLoadedMetadata
            }
          />
        )
      }

      if (isImage) {
        return (
          <div
            className="absolute inset-0 z-0 bg-center bg-cover"
            style={{
              backgroundImage: `url(local-file:///${normalizedPath})`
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
            src={`local-file:///${slide.imagePath.replace(/\\/g, '/')}`}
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
                  src={`local-file:///${slide.imagePath.replace(/\\/g, '/')}`}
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
                  src={`local-file:///${slide.imagePath.replace(/\\/g, '/')}`}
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
  const isLiveVideo = /\.(mp4|webm|mov|ogg)$/i.test(liveBackgroundNormalized)
  const isLiveAudio = /\.(mp3|wav|m4a|aac|flac)$/i.test(liveBackgroundNormalized)
  const isLiveMediaActive = !isBlackout && liveBackgroundMedia && (isLiveVideo || isLiveAudio)

  const previewBackgroundNormalized = previewBackgroundMedia?.replace(/\\/g, '/') || ''
  const isPreviewVideo = /\.(mp4|webm|mov|ogg)$/i.test(previewBackgroundNormalized)
  const isPreviewAudio = /\.(mp3|wav|m4a|aac|flac)$/i.test(previewBackgroundNormalized)
  const isPreviewMediaActive = previewBackgroundMedia && (isPreviewVideo || isPreviewAudio)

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
            {!getIsForegroundMedia(previewBackgroundMedia) &&
              renderSlideContent(activePreviewSlide, activePreviewText, isPreviewScripture)}

            {isTimerActive && (
              <div className="absolute top-xs right-xs z-20 bg-black/55 backdrop-blur-xs text-white text-[7px] font-mono font-bold px-xs py-[2px] rounded-md border border-white/10 select-none">
                {formatTime(countdownTimeLeft)}
              </div>
            )}
            {/* Tag */}
            <div className="absolute bottom-[2px] left-[4px] text-[7px] text-text-muted/40 font-mono z-20">
              PREVIEW ONLY
            </div>

            {isPreviewMediaActive && (
              <div className="absolute bottom-[10px] left-xs right-xs z-30 bg-black/85 backdrop-blur-xs px-sm py-[4px] flex items-center justify-between gap-xs text-white opacity-0 hover:opacity-100 transition-opacity duration-normal rounded border border-white/10">
                {/* Play/Pause */}
                <button
                  type="button"
                  onClick={handlePreviewPlayPause}
                  className="text-white hover:text-action-primary bg-transparent border-0 cursor-pointer p-0 flex items-center"
                >
                  {isPreviewPlaying ? (
                    <Pause size={10} weight="fill" />
                  ) : (
                    <Play size={10} weight="fill" />
                  )}
                </button>

                {/* Scrub range input */}
                <input
                  type="range"
                  min={0}
                  max={previewDuration || 100}
                  value={previewCurrentTime}
                  onChange={handlePreviewSeek}
                  className="flex-1 h-[3px] rounded-lg appearance-none cursor-pointer bg-white/20 accent-action-primary focus:outline-none"
                  style={{
                    background: `linear-gradient(to right, var(--color-action-primary, #6366f1) 0%, var(--color-action-primary, #6366f1) ${previewDuration ? (previewCurrentTime / previewDuration) * 100 : 0}%, rgba(255,255,255,0.2) ${previewDuration ? (previewCurrentTime / previewDuration) * 100 : 0}%, rgba(255,255,255,0.2) 100%)`
                  }}
                />

                {/* Time Badge */}
                <span className="text-[7px] font-mono text-white/70 select-none">
                  {formatTime(Math.round(previewCurrentTime))}/
                  {formatTime(Math.round(previewDuration))}
                </span>

                {/* Mute Toggle */}
                <button
                  type="button"
                  onClick={handlePreviewMuteToggle}
                  className="text-white hover:text-action-primary bg-transparent border-0 cursor-pointer p-0 flex items-center"
                >
                  {isPreviewMuted ? (
                    <SpeakerSimpleSlash size={10} weight="bold" />
                  ) : (
                    <SpeakerSimpleHigh size={10} weight="bold" />
                  )}
                </button>

                {/* Loop Toggle */}
                <button
                  type="button"
                  onClick={handlePreviewLoopToggle}
                  className={`bg-transparent border-0 cursor-pointer p-0 flex items-center transition-colors duration-fast ${
                    isPreviewLooping ? 'text-action-primary' : 'text-white/40 hover:text-white'
                  }`}
                >
                  <Repeat size={10} weight="bold" />
                </button>
              </div>
            )}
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
              {!isBlackout &&
                !isLogoOnly &&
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

            {isLiveMediaActive && (
              <div className="absolute bottom-[10px] left-xs right-xs z-30 bg-black/85 backdrop-blur-xs px-sm py-[4px] flex items-center justify-between gap-xs text-white opacity-0 hover:opacity-100 transition-opacity duration-normal rounded border border-white/10">
                {/* Play/Pause */}
                <button
                  type="button"
                  onClick={handleLivePlayPause}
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
                  onChange={handleLiveSeek}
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
                  onClick={handleLiveMuteToggle}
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
                  onClick={handleLiveLoopToggle}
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
