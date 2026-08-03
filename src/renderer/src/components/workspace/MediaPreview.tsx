import React, { useRef, useState, useEffect, useCallback } from 'react'
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  X,
  Repeat,
  SpeakerSimpleHigh,
  SpeakerSimpleSlash
} from '@phosphor-icons/react'
import { Slide } from './SlideEditor'

export interface MediaPreviewProps {
  mediaPath: string
  slideText: string
  activeSlide?: Slide
  isScripture?: boolean
  onGoLive: () => void
  onClose: () => void
  mediaTitle: string
}

export const MediaPreview: React.FC<MediaPreviewProps> = ({
  mediaPath,
  slideText,
  activeSlide,
  isScripture,
  onGoLive,
  onClose,
  mediaTitle
}) => {
  const videoRef = useRef<HTMLVideoElement>(null)
  const audioRef = useRef<HTMLAudioElement>(null)

  const [isPlaying, setIsPlaying] = useState(true)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [isLooping, setIsLooping] = useState(true)
  const [isMuted, setIsMuted] = useState(true) // Start muted by default to bypass Chromium autoplay restrictions

  const normalizedPath = mediaPath.replace(/\\/g, '/')
  const isVideo = /\.(mp4|webm|mov|ogg)$/i.test(normalizedPath)
  const isAudio = /\.(mp3|wav|ogg|m4a)$/i.test(normalizedPath)
  const isImage = /\.(png|jpg|jpeg|gif|webp|bmp)$/i.test(normalizedPath)

  const getActiveElement = useCallback((): HTMLVideoElement | HTMLAudioElement | null => {
    if (isVideo) return videoRef.current
    if (isAudio) return audioRef.current
    return null
  }, [isVideo, isAudio])

  // Sync state on load & force play to avoid freeze
  useEffect(() => {
    const el = getActiveElement()
    if (el) {
      // Re-initialize player options
      el.muted = isMuted
      el.loop = isLooping
      el.currentTime = 0

      // Force play asynchronously to handle Chromium policy safely
      el.play().catch((err) => {
        console.warn('Initial autoplay blocked: attempting muted fallback.', err)
        el.muted = true
        setIsMuted(true)
        el.play().catch(console.error)
      })

      const timer = setTimeout(() => {
        setIsPlaying(true)
        setCurrentTime(0)
        setDuration(el.duration || 0)
      }, 0)
      return () => clearTimeout(timer)
    }
    return undefined
  }, [mediaPath, getActiveElement, isMuted, isLooping])

  const handleTimeUpdate = (): void => {
    const el = getActiveElement()
    if (el) {
      setCurrentTime(el.currentTime)
    }
  }

  const handleDurationChange = (): void => {
    const el = getActiveElement()
    if (el) {
      setDuration(el.duration || 0)
    }
  }

  const handlePlayPause = (e: React.MouseEvent): void => {
    e.stopPropagation()
    const el = getActiveElement()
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

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const el = getActiveElement()
    if (el) {
      const val = parseFloat(e.target.value)
      el.currentTime = val
      setCurrentTime(val)
    }
  }

  const handleSkipBack = (e: React.MouseEvent): void => {
    e.stopPropagation()
    const el = getActiveElement()
    if (el) {
      el.currentTime = Math.max(0, el.currentTime - 10)
      setCurrentTime(el.currentTime)
    }
  }

  const handleSkipForward = (e: React.MouseEvent): void => {
    e.stopPropagation()
    const el = getActiveElement()
    if (el) {
      el.currentTime = Math.min(duration, el.currentTime + 10)
      setCurrentTime(el.currentTime)
    }
  }

  const handleMuteToggle = (e: React.MouseEvent): void => {
    e.stopPropagation()
    const el = getActiveElement()
    if (el) {
      const nextMuted = !el.muted
      el.muted = nextMuted
      setIsMuted(nextMuted)
    }
  }

  const handleLoopToggle = (e: React.MouseEvent): void => {
    e.stopPropagation()
    const el = getActiveElement()
    if (el) {
      const nextLoop = !el.loop
      el.loop = nextLoop
      setIsLooping(nextLoop)
    }
  }

  const formatTime = (secs: number): string => {
    const mins = Math.floor(secs / 60)
    const s = Math.floor(secs % 60)
    return `${mins}:${String(s).padStart(2, '0')}`
  }

  // Simple slide text renderer matching OutputPreview styling
  const renderTextContent = (): React.ReactNode => {
    if (!slideText) return null

    if (isScripture) {
      const parts = slideText.split('\n\n')
      const ref = parts[0] || ''
      const body = parts.slice(1).join('\n\n') || ''
      return (
        <div className="absolute bottom-sm left-sm right-sm z-10 flex flex-col items-center bg-black/75 backdrop-blur-xs p-xs rounded border border-white/10 text-center font-sans">
          <span className="text-[8px] tracking-wider uppercase text-action-primary font-bold leading-none">
            {ref}
          </span>
          <span className="text-[11px] text-white font-semibold leading-normal mt-[2px] max-w-[90%]">
            {body}
          </span>
        </div>
      )
    }

    if (activeSlide && activeSlide.layout === 'lower-third') {
      return (
        <div className="absolute bottom-xs left-xs right-xs z-10 bg-black/75 backdrop-blur-xs p-xs rounded border border-white/10 text-center flex flex-col items-center font-sans">
          <span className="text-white text-[10px] font-semibold leading-normal max-w-[90%]">
            {slideText}
          </span>
        </div>
      )
    }

    return (
      <span className="relative z-10 text-white text-[13px] font-bold drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)] leading-normal whitespace-pre-line text-center px-sm break-words max-w-[90%] font-sans">
        {slideText}
      </span>
    )
  }

  return (
    <div className="flex flex-col h-full bg-background select-none">
      {/* Header */}
      <div className="px-md py-xs border-b border-border-subtle bg-background-secondary/30 flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wider text-text-secondary">
          Media Preview: {mediaTitle}
        </span>
        <div className="flex items-center gap-xs">
          <button
            onClick={onGoLive}
            className="text-[9px] font-bold uppercase tracking-wider bg-status-live hover:bg-status-live-hover text-white px-sm py-[2px] rounded-md cursor-pointer border-0 flex items-center gap-3xs select-none active:scale-95 transition-all duration-fast"
          >
            <Play size={10} weight="fill" />
            <span>Go Live</span>
          </button>
          <button
            onClick={onClose}
            className="text-[9px] font-bold uppercase tracking-wider bg-transparent hover:bg-background-secondary text-text-muted hover:text-text-primary px-sm py-[2px] rounded-md cursor-pointer border border-border-subtle flex items-center gap-3xs select-none active:scale-95 transition-all duration-fast"
          >
            <X size={10} />
            <span>Exit Preview</span>
          </button>
        </div>
      </div>

      {/* Main content player */}
      <div className="flex-1 flex flex-col items-center justify-center p-md bg-background-secondary/10 overflow-y-auto">
        <div className="w-full max-w-[420px] flex flex-col gap-xs">
          {/* Output Display area - reduced size to prevent vertical scroll */}
          <div className="w-full aspect-video bg-black border border-border rounded-lg relative flex items-center justify-center p-sm shadow-md overflow-hidden shrink-0">
            {isVideo && (
              <video
                ref={videoRef}
                src={`local-file:///${normalizedPath}`}
                autoPlay
                loop={isLooping}
                muted={isMuted}
                className="absolute inset-0 z-0 w-full h-full object-cover"
                onTimeUpdate={handleTimeUpdate}
                onDurationChange={handleDurationChange}
              />
            )}

            {isAudio && (
              <div className="absolute inset-0 z-0 flex flex-col items-center justify-center bg-background-secondary/40 gap-2xs">
                <span className="text-2xl">🎵</span>
                <span className="text-[10px] text-text-muted font-mono">{mediaTitle}</span>
                <audio
                  ref={audioRef}
                  src={`local-file:///${normalizedPath}`}
                  autoPlay
                  loop={isLooping}
                  muted={isMuted}
                  onTimeUpdate={handleTimeUpdate}
                  onDurationChange={handleDurationChange}
                />
              </div>
            )}

            {isImage && (
              <div
                className="absolute inset-0 z-0 bg-center bg-cover"
                style={{
                  backgroundImage: `url(local-file:///${normalizedPath})`
                }}
              />
            )}

            {/* Slide overlay text */}
            {renderTextContent()}
          </div>

          {/* Timeline and playback controls */}
          {(isVideo || isAudio) && (
            <div className="flex flex-col gap-2xs mt-2xs">
              {/* Scrub Slider */}
              <div className="flex items-center gap-xs">
                <span className="text-[8px] font-mono text-text-muted select-none w-8 text-right">
                  {formatTime(currentTime)}
                </span>
                <input
                  type="range"
                  min={0}
                  max={duration || 100}
                  value={currentTime}
                  onChange={handleSeek}
                  className="flex-1 h-[3px] rounded-lg appearance-none cursor-pointer bg-white/10 accent-action-primary focus:outline-none"
                  style={{
                    background: `linear-gradient(to right, var(--color-action-primary, #6366f1) 0%, var(--color-action-primary, #6366f1) ${duration ? (currentTime / duration) * 100 : 0}%, rgba(255,255,255,0.1) ${duration ? (currentTime / duration) * 100 : 0}%, rgba(255,255,255,0.1) 100%)`
                  }}
                />
                <span className="text-[8px] font-mono text-text-muted select-none w-8">
                  {formatTime(duration)}
                </span>
              </div>

              {/* Control Buttons - Centered layout with Loop and Mute toggles added */}
              <div className="flex items-center justify-center gap-sm mt-3xs">
                {/* Loop Toggle */}
                <button
                  type="button"
                  onClick={handleLoopToggle}
                  title={isLooping ? 'Disable Loop' : 'Enable Loop'}
                  className={`bg-transparent border-0 cursor-pointer p-xs flex items-center justify-center rounded hover:bg-background-secondary transition-all active:scale-90 ${
                    isLooping
                      ? 'text-action-primary font-bold'
                      : 'text-text-muted hover:text-text-primary'
                  }`}
                >
                  <Repeat size={12} weight="bold" />
                </button>

                {/* Skip Back */}
                <button
                  type="button"
                  onClick={handleSkipBack}
                  title="Skip back 10s"
                  className="text-text-secondary hover:text-action-primary bg-transparent border-0 cursor-pointer p-xs flex items-center justify-center rounded hover:bg-background-secondary transition-all active:scale-90"
                >
                  <SkipBack size={14} weight="fill" />
                </button>

                {/* Play/Pause */}
                <button
                  type="button"
                  onClick={handlePlayPause}
                  title={isPlaying ? 'Pause' : 'Play'}
                  className="w-7 h-7 rounded-full bg-action-primary hover:bg-action-primary-hover active:bg-action-primary-active text-white flex items-center justify-center shadow cursor-pointer border-0 active:scale-90 transition-all"
                >
                  {isPlaying ? <Pause size={12} weight="fill" /> : <Play size={12} weight="fill" />}
                </button>

                {/* Skip Forward */}
                <button
                  type="button"
                  onClick={handleSkipForward}
                  title="Skip forward 10s"
                  className="text-text-secondary hover:text-action-primary bg-transparent border-0 cursor-pointer p-xs flex items-center justify-center rounded hover:bg-background-secondary transition-all active:scale-90"
                >
                  <SkipForward size={14} weight="fill" />
                </button>

                {/* Mute Toggle */}
                <button
                  type="button"
                  onClick={handleMuteToggle}
                  title={isMuted ? 'Unmute' : 'Mute'}
                  className="text-text-secondary hover:text-action-primary bg-transparent border-0 cursor-pointer p-xs flex items-center justify-center rounded hover:bg-background-secondary transition-all active:scale-90"
                >
                  {isMuted ? (
                    <SpeakerSimpleSlash size={12} weight="bold" />
                  ) : (
                    <SpeakerSimpleHigh size={12} weight="bold" />
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
