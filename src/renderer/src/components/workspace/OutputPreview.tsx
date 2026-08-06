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
import { LiveRenderer } from './LiveRenderer'
import { MediaInfo } from '../../../../shared/types'
import { toLocalFileUrl } from '../../../../shared/utils'
import { OutputManager } from './OutputManager'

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
  const {
    previewBackgroundMedia,
    liveBackgroundMedia,
    mediaList,
    recentUploads,
    playback,
    setPlayback,
    seekPlayback,
    togglePlaybackPlaying,
    togglePlaybackMuted,
    togglePlaybackLooping
  } = useMediaStore()

  const liveVideoRef = React.useRef<HTMLVideoElement>(null)
  const liveAudioRef = React.useRef<HTMLAudioElement>(null)
  const previewVideoRef = React.useRef<HTMLVideoElement>(null)
  const previewAudioRef = React.useRef<HTMLAudioElement>(null)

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

  /** Keep a follower <video>/<audio> aligned with the shared playback clock */
  const syncFollower = React.useCallback(
    (
      el: HTMLVideoElement | HTMLAudioElement | null,
      options: { forceMuted: boolean; forceSeek: boolean }
    ): void => {
      if (!el) return

      el.loop = playback.isLooping
      el.muted = options.forceMuted ? true : playback.isMuted

      if (options.forceSeek || !playback.isPlaying) {
        if (Math.abs(el.currentTime - playback.currentTime) > 0.12) {
          try {
            el.currentTime = playback.currentTime
          } catch {
            /* ignore until seekable */
          }
        }
      }

      if (playback.isPlaying && el.paused) {
        el.play().catch(() => {
          /* preview is always muted so autoplay should succeed */
        })
      } else if (!playback.isPlaying && !el.paused) {
        el.pause()
      }
    },
    [
      playback.isPlaying,
      playback.isLooping,
      playback.isMuted,
      playback.currentTime,
      playback.seekEpoch
    ]
  )

  // Preview output is a silent visual mirror of Media Preview controls
  React.useEffect(() => {
    syncFollower(getPreviewActiveMediaElement(), {
      forceMuted: true,
      forceSeek: true
    })
  }, [
    syncFollower,
    getPreviewActiveMediaElement,
    previewBackgroundMedia,
    playback.seekEpoch,
    playback.isPlaying,
    playback.isLooping
  ])

  // Live output follows the same clock (shared mute/loop) and resumes mid-stream
  React.useEffect(() => {
    syncFollower(getLiveActiveMediaElement(), {
      forceMuted: false,
      forceSeek: true
    })
  }, [
    syncFollower,
    getLiveActiveMediaElement,
    liveBackgroundMedia,
    playback.seekEpoch,
    playback.isPlaying,
    playback.isLooping,
    playback.isMuted
  ])

  const handleFollowerLoadedMetadata = (
    e: React.SyntheticEvent<HTMLVideoElement | HTMLAudioElement>,
    role: 'preview' | 'live'
  ): void => {
    const el = e.currentTarget
    el.loop = playback.isLooping
    el.muted = role === 'preview' ? true : playback.isMuted

    // Resume from shared clock instead of restarting at 0
    try {
      el.currentTime = playback.currentTime
    } catch {
      /* ignore */
    }

    if (el.duration && !Number.isNaN(el.duration)) {
      setPlayback({ duration: el.duration })
    }

    if (playback.isPlaying) {
      el.play().catch(console.error)
    } else {
      el.pause()
    }
  }

  const handleLivePlayPause = (e: React.MouseEvent): void => {
    e.stopPropagation()
    togglePlaybackPlaying()
  }

  const handleLiveMuteToggle = (e: React.MouseEvent): void => {
    e.stopPropagation()
    togglePlaybackMuted()
  }

  const handleLiveLoopToggle = (e: React.MouseEvent): void => {
    e.stopPropagation()
    togglePlaybackLooping()
  }

  const handleLiveSeek = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const val = parseFloat(e.target.value)
    seekPlayback(val)
  }

  const {
    defaultTransition,
    defaultTransitionDuration,
    scriptureFont,
    scriptureLayout,
    scriptureVerseLayout,
    scriptureBackground,
    scriptureBackgroundCustomColor,
    outputs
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
        // Preview mirror is always silent; Live respects shared mute
        const muted = type === 'preview' ? true : playback.isMuted

        return (
          <video
            key={`${type}-${normalizedPath}`}
            ref={type === 'live' ? liveVideoRef : previewVideoRef}
            className="absolute inset-0 z-0 w-full h-full object-cover"
            src={toLocalFileUrl(normalizedPath)}
            loop={playback.isLooping}
            muted={muted}
            preload={preloadVal}
            playsInline
            onLoadedMetadata={(e) => handleFollowerLoadedMetadata(e, type)}
          />
        )
      }

      if (isAudio) {
        const muted = type === 'preview' ? true : playback.isMuted
        return (
          <audio
            key={`${type}-${normalizedPath}`}
            ref={type === 'live' ? liveAudioRef : previewAudioRef}
            src={toLocalFileUrl(normalizedPath)}
            loop={playback.isLooping}
            muted={muted}
            onLoadedMetadata={(e) => handleFollowerLoadedMetadata(e, type)}
          />
        )
      }

      if (isImage) {
        return (
          <div
            className="absolute inset-0 z-0 bg-center bg-cover"
            style={{
              backgroundImage: `url(${toLocalFileUrl(normalizedPath)})`
            }}
          />
        )
      }
    }

    return null
  }

  const renderStyledText = (text: string): React.ReactNode => {
    const tokens = text.split(/(\*\*\*.*?\*\*\*|\*\*.*?\*\*|\*.*?\*|\[.*?\]\(.*?\))/g)
    return tokens.map((token, idx) => {
      if (token.startsWith('***') && token.endsWith('***')) {
        return (
          <strong key={idx} className="font-bold italic">
            {token.slice(3, -3)}
          </strong>
        )
      }
      if (token.startsWith('**') && token.endsWith('**')) {
        return (
          <strong key={idx} className="font-bold">
            {token.slice(2, -2)}
          </strong>
        )
      }
      if (token.startsWith('*') && token.endsWith('*')) {
        return (
          <em key={idx} className="italic">
            {token.slice(1, -1)}
          </em>
        )
      }
      if (token.startsWith('[') && token.includes('](')) {
        const match = /\[(.*?)\]\((.*?)\)/.exec(token)
        if (match) {
          const linkText = match[1]
          const linkUrl = match[2]
          return (
            <a
              key={idx}
              href={linkUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:opacity-85"
              style={{ color: 'inherit' }}
              onClick={(e) => {
                e.stopPropagation()
              }}
            >
              {linkText}
            </a>
          )
        }
      }
      return token
    })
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

    // Check if the slide has absolute positioning elements
    if (slide.elements && Array.isArray(slide.elements)) {
      return (
        <div
          className="absolute inset-0 z-10 w-full h-full overflow-hidden"
          style={{ containerType: 'size' }}
        >
          {slide.elements.map((el, elIdx) => {
            if (el.type === 'image' && el.imagePath) {
              return (
                <img
                  key={elIdx}
                  src={`file:///${el.imagePath.replace(/\\/g, '/')}`}
                  style={{
                    position: 'absolute',
                    left: `${el.x}%`,
                    top: `${el.y}%`,
                    width: `${el.w}%`,
                    height: `${el.h}%`,
                    objectFit: 'contain'
                  }}
                  className="pointer-events-none"
                  alt="Slide asset"
                />
              )
            }
            if (el.type === 'text') {
              const ptSize = el.fontSize || 18
              const fontSizeCqw = (ptSize / 960) * 100

              return (
                <div
                  key={elIdx}
                  style={{
                    position: 'absolute',
                    left: `${el.x}%`,
                    top: `${el.y}%`,
                    width: `${el.w}%`,
                    height: `${el.h}%`,
                    color: el.color || '#ffffff',
                    fontSize: `${fontSizeCqw}cqw`,
                    fontFamily: el.fontFamily || 'sans-serif',
                    textAlign: el.align || 'left',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word'
                  }}
                  className="leading-normal select-text font-semibold"
                >
                  <div>{renderStyledText(el.text || '')}</div>
                </div>
              )
            }
            return null
          })}
        </div>
      )
    }

    switch (slide.layout) {
      case 'image-only':
        return slide.imagePath ? (
          <img
            src={toLocalFileUrl(slide.imagePath)}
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
              {renderStyledText(text)}
            </div>
            <div className="w-[45%] h-full flex items-center justify-center">
              {slide.imagePath ? (
                <img
                  src={toLocalFileUrl(slide.imagePath)}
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
              {renderStyledText(text)}
            </div>
            <div className="w-full h-[55%] flex items-center justify-center pb-2xs">
              {slide.imagePath ? (
                <img
                  src={toLocalFileUrl(slide.imagePath)}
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
              {renderStyledText(text)}
            </span>
          </div>
        )

      case 'text-only':
      default:
        return (
          <span className="relative z-10 text-white text-[10px] font-bold drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)] leading-normal whitespace-pre-line text-center px-xs select-text break-all">
            {renderStyledText(text)}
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
          <div
            style={{ containerType: 'size' }}
            className="w-full max-w-[260px] aspect-video bg-black border border-border rounded-md relative flex items-center justify-center p-xs shadow-inner text-center overflow-hidden"
          >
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
            {/* Tag — media controls live in Media Preview; this is a silent mirror */}
            <div className="absolute bottom-[2px] left-[4px] text-[7px] text-text-muted/40 font-mono z-20">
              {isPreviewMediaActive ? 'MIRROR · CONTROLS IN MEDIA PREVIEW' : 'PREVIEW ONLY'}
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
            className={`w-full max-w-[260px] aspect-video bg-black border rounded-md relative flex items-center justify-center shadow-inner text-center overflow-hidden transition-all duration-fast ${liveRingClass}`}
          >
            <LiveRenderer
              payload={{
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
                scriptureVerseLayout,
                profile: outputs?.audience || {
                  id: 'audience',
                  layout: 'full',
                  backgroundMode: 'theme'
                },
                playback
              }}
              liveVideoRef={liveVideoRef}
              liveAudioRef={liveAudioRef}
              compact
            />

            {/* Clear mode — blank live area indicator (local only, not on audience display) */}
            {isClear && !isBlackout && !isLogoOnly && (
              <span className="absolute z-40 text-[9px] text-status-warning/40 font-semibold uppercase tracking-wider">
                Output Cleared
              </span>
            )}

            {isLiveMediaActive && (
              <div className="absolute bottom-[10px] left-xs right-xs z-30 bg-black/85 backdrop-blur-xs px-sm py-[4px] flex items-center justify-between gap-xs text-white opacity-0 hover:opacity-100 transition-opacity duration-normal rounded border border-white/10">
                <button
                  type="button"
                  onClick={handleLivePlayPause}
                  className="text-white hover:text-action-primary bg-transparent border-0 cursor-pointer p-0 flex items-center"
                >
                  {playback.isPlaying ? (
                    <Pause size={10} weight="fill" />
                  ) : (
                    <Play size={10} weight="fill" />
                  )}
                </button>

                <input
                  type="range"
                  min={0}
                  max={playback.duration || 100}
                  value={playback.currentTime}
                  onChange={handleLiveSeek}
                  className="flex-1 h-[3px] rounded-lg appearance-none cursor-pointer bg-white/20 accent-action-primary focus:outline-none"
                  style={{
                    background: `linear-gradient(to right, var(--color-action-primary, #6366f1) 0%, var(--color-action-primary, #6366f1) ${playback.duration ? (playback.currentTime / playback.duration) * 100 : 0}%, rgba(255,255,255,0.2) ${playback.duration ? (playback.currentTime / playback.duration) * 100 : 0}%, rgba(255,255,255,0.2) 100%)`
                  }}
                />

                <span className="text-[7px] font-mono text-white/70 select-none">
                  {formatTime(Math.round(playback.currentTime))}/
                  {formatTime(Math.round(playback.duration))}
                </span>

                <button
                  type="button"
                  onClick={handleLiveMuteToggle}
                  className="text-white hover:text-action-primary bg-transparent border-0 cursor-pointer p-0 flex items-center"
                >
                  {playback.isMuted ? (
                    <SpeakerSimpleSlash size={10} weight="bold" />
                  ) : (
                    <SpeakerSimpleHigh size={10} weight="bold" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleLiveLoopToggle}
                  className={`bg-transparent border-0 cursor-pointer p-0 flex items-center transition-colors duration-fast ${
                    playback.isLooping ? 'text-action-primary' : 'text-white/40 hover:text-white'
                  }`}
                >
                  <Repeat size={10} weight="bold" />
                </button>
              </div>
            )}

            {/* Resolution tag */}
            <div className="absolute bottom-[2px] right-[4px] text-[7px] text-text-muted/40 font-mono z-20">
              LIVE
            </div>
          </div>
        </div>
      </div>
      <OutputManager />
    </div>
  )
}
