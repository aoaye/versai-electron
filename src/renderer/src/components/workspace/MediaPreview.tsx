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
import { ProjectSlide } from '../../../../shared/types'
import { toLocalFileUrl } from '../../../../shared/utils'
import { classifyMediaPath } from '../../../../shared/mediaPath'
import { formatDurationSeconds as formatTime } from '../../../../shared/timeFormat'
import { resolveDisplayTemplate } from '../../../../shared/displayTemplates'
import type { DisplayContentType } from '../../../../shared/displayTemplates'
import { fitAspectBox, resolveOutputAspectRatio } from '../../../../shared/outputAspectRatio'
import { useMediaStore, useSettingsStore } from '../../stores'
import { releaseMediaElement } from '../../utils/releaseMediaElement'
import { SlideStageContent } from './SlideStageContent'
import { getSlideStageContentProps } from '../../utils/outputRenderGuards'
import { Button } from '../ui'
import { useAudioRoutingMediaAttach } from '../../hooks/useAudioRoutingMediaAttach'

export interface MediaPreviewProps {
  mediaPath: string
  slideText: string
  activeSlide?: ProjectSlide
  isScripture?: boolean
  /** Assignment-matrix row for overlay text (item type; `media` when item is media). */
  contentType?: DisplayContentType
  onGoLive: () => void
  onClose: () => void
  mediaTitle: string
}

/**
 * Master media controller. Playback state is shared via mediaStore so the
 * Output Preview (visual mirror) and Live output stay in sync.
 */
export const MediaPreview: React.FC<MediaPreviewProps> = ({
  mediaPath,
  slideText,
  activeSlide,
  isScripture,
  contentType,
  onGoLive,
  onClose,
  mediaTitle
}) => {
  const videoRef = useRef<HTMLVideoElement>(null)
  const audioRef = useRef<HTMLAudioElement>(null)
  const frameSlotRef = useRef<HTMLDivElement>(null)
  const [slotSize, setSlotSize] = useState({ width: 0, height: 0 })
  useAudioRoutingMediaAttach(videoRef)
  useAudioRoutingMediaAttach(audioRef)

  const playback = useMediaStore((s) => s.playback)
  const liveBackgroundMedia = useMediaStore((s) => s.liveBackgroundMedia)
  const setPlayback = useMediaStore((s) => s.setPlayback)
  const seekPlayback = useMediaStore((s) => s.seekPlayback)
  const togglePlaybackPlaying = useMediaStore((s) => s.togglePlaybackPlaying)
  const togglePlaybackMuted = useMediaStore((s) => s.togglePlaybackMuted)
  const togglePlaybackLooping = useMediaStore((s) => s.togglePlaybackLooping)

  const normalizedPath = mediaPath.replace(/\\/g, '/')
  const kind = classifyMediaPath(normalizedPath)
  const isVideo = kind === 'video'
  const isAudio = kind === 'audio'
  const isImage = kind === 'image'

  const sameMediaIsLive =
    !!liveBackgroundMedia &&
    liveBackgroundMedia.replace(/\\/g, '/').toLowerCase() === normalizedPath.toLowerCase()

  // Avoid double-audio: when this clip is already Live, keep the workspace player silent
  const elementMuted = sameMediaIsLive ? true : playback.isMuted

  const getActiveElement = useCallback((): HTMLVideoElement | HTMLAudioElement | null => {
    if (isVideo) return videoRef.current
    if (isAudio) return audioRef.current
    return null
  }, [isVideo, isAudio])

  // Release decoder buffers on path change / unmount (VRS-068)
  useEffect(() => {
    const video = videoRef.current
    const audio = audioRef.current
    return () => {
      releaseMediaElement(video)
      releaseMediaElement(audio)
    }
  }, [mediaPath])

  useEffect(() => {
    const el = frameSlotRef.current
    if (!el) return
    const update = (): void => {
      const rect = el.getBoundingClientRect()
      setSlotSize((prev) =>
        prev.width === rect.width && prev.height === rect.height
          ? prev
          : { width: rect.width, height: rect.height }
      )
    }
    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Apply play/pause, loop, and mute to the master element (not currentTime every tick)
  useEffect(() => {
    const el = getActiveElement()
    if (!el) return

    el.loop = playback.isLooping
    el.muted = elementMuted

    if (playback.isPlaying && el.paused) {
      el.play().catch((err) => {
        console.warn('Autoplay blocked: forcing muted fallback.', err)
        el.muted = true
        setPlayback({ isMuted: true })
        el.play().catch(console.error)
      })
    } else if (!playback.isPlaying && !el.paused) {
      el.pause()
    }
  }, [
    playback.isPlaying,
    playback.isLooping,
    elementMuted,
    getActiveElement,
    setPlayback,
    mediaPath
  ])

  // Explicit seeks (scrub / skip / go-live resume) via seekEpoch
  useEffect(() => {
    const el = getActiveElement()
    if (!el) return
    try {
      if (Math.abs(el.currentTime - playback.currentTime) > 0.05) {
        el.currentTime = playback.currentTime
      }
    } catch {
      /* metadata may not be ready yet */
    }
  }, [playback.seekEpoch, getActiveElement, playback.currentTime])

  // Publish time/duration from the master element
  const handleTimeUpdate = (): void => {
    const el = getActiveElement()
    if (!el) return
    setPlayback({
      currentTime: el.currentTime,
      duration: el.duration && !Number.isNaN(el.duration) ? el.duration : playback.duration,
      isPlaying: !el.paused
    })
  }

  const handleDurationChange = (): void => {
    const el = getActiveElement()
    if (el && el.duration && !Number.isNaN(el.duration)) {
      setPlayback({ duration: el.duration })
    }
  }

  const handlePlayPause = (e: React.MouseEvent): void => {
    e.stopPropagation()
    togglePlaybackPlaying()
  }

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const val = parseFloat(e.target.value)
    seekPlayback(val)
    const el = getActiveElement()
    if (el) {
      el.currentTime = val
    }
  }

  const handleSkipBack = (e: React.MouseEvent): void => {
    e.stopPropagation()
    const next = Math.max(0, playback.currentTime - 10)
    seekPlayback(next)
    const el = getActiveElement()
    if (el) el.currentTime = next
  }

  const handleSkipForward = (e: React.MouseEvent): void => {
    e.stopPropagation()
    const next = Math.min(playback.duration || playback.currentTime + 10, playback.currentTime + 10)
    seekPlayback(next)
    const el = getActiveElement()
    if (el) el.currentTime = next
  }

  const handleMuteToggle = (e: React.MouseEvent): void => {
    e.stopPropagation()
    togglePlaybackMuted()
  }

  const handleLoopToggle = (e: React.MouseEvent): void => {
    e.stopPropagation()
    togglePlaybackLooping()
  }

  const defaultPresentationFont = useSettingsStore((s) => s.defaultPresentationFont)
  const outputAspectRatio = useSettingsStore((s) => s.outputAspectRatio)
  const resolvedAspectRatio = resolveOutputAspectRatio(outputAspectRatio)
  const frameBox = fitAspectBox({
    maxWidth: slotSize.width > 0 ? Math.min(420, slotSize.width) : 420,
    maxHeight: slotSize.height > 0 ? slotSize.height : 240,
    ratio: resolvedAspectRatio.ratio
  })
  const displayTemplates = useSettingsStore((s) => s.displayTemplates)
  const displayTemplateAssignments = useSettingsStore((s) => s.displayTemplateAssignments)
  const resolvedContentType: DisplayContentType | undefined = isScripture
    ? 'scripture'
    : contentType
  const template = resolveDisplayTemplate({
    templates: displayTemplates,
    assignments: displayTemplateAssignments,
    outputId: 'audience',
    slide: activeSlide,
    contentType: resolvedContentType
  })

  const renderTextContent = (): React.ReactNode => {
    if (!slideText && !activeSlide?.text) return null

    return (
      <div className="absolute inset-0 z-10 flex flex-col items-center justify-center pointer-events-none">
        <SlideStageContent
          {...getSlideStageContentProps({
            activeLiveSlide: activeSlide,
            liveOutputText: slideText,
            isLiveScripture: isScripture,
            template,
            defaultPresentationFont,
            compact: true
          })}
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full min-h-0 overflow-hidden bg-background select-none">
      <div className="px-md py-xs border-b border-border-subtle bg-background-secondary/30 flex items-center justify-between gap-xs shrink-0">
        <span className="text-xs font-bold uppercase tracking-wider text-text-secondary min-w-0 truncate">
          Media Preview: {mediaTitle}
          {sameMediaIsLive && (
            <span className="ml-xs text-status-live text-[9px] font-bold">● LIVE</span>
          )}
        </span>
        <div className="flex items-center gap-xs shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onGoLive}
            className="h-auto min-h-0 [&_svg]:size-[unset] text-[9px] font-bold uppercase tracking-wider bg-status-live hover:bg-status-live-hover text-white px-sm py-[2px] rounded-md cursor-pointer border-0 flex items-center gap-3xs select-none active:scale-95 transition-all duration-fast"
          >
            <Play size={10} weight="fill" />
            <span>Go Live</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            className="h-auto min-h-0 [&_svg]:size-[unset] text-[9px] font-bold uppercase tracking-wider bg-transparent hover:bg-background-secondary text-text-muted hover:text-text-primary px-sm py-[2px] rounded-md cursor-pointer border border-border-subtle flex items-center gap-3xs select-none active:scale-95 transition-all duration-fast"
          >
            <X size={10} />
            <span>Exit Preview</span>
          </Button>
        </div>
      </div>

      <div className="flex-1 min-h-0 flex flex-col items-center justify-center p-md bg-background-secondary/10 overflow-hidden">
        <div className="w-full max-w-[420px] h-full min-h-0 flex flex-col justify-center gap-xs">
          <div
            ref={frameSlotRef}
            className="flex-1 min-h-0 w-full flex items-center justify-center"
          >
            <div
              data-testid="media-preview-frame"
              style={{
                width: frameBox.width,
                height: frameBox.height,
                aspectRatio: resolvedAspectRatio.cssAspectRatio
              }}
              className="relative max-w-full max-h-full bg-black border border-border rounded-lg flex items-center justify-center p-sm shadow-md overflow-hidden"
            >
              {isVideo && (
                <video
                  key={normalizedPath}
                  ref={videoRef}
                  src={toLocalFileUrl(normalizedPath)}
                  loop={playback.isLooping}
                  muted={elementMuted}
                  playsInline
                  preload="auto"
                  className="absolute inset-0 z-0 w-full h-full object-contain"
                  onTimeUpdate={handleTimeUpdate}
                  onDurationChange={handleDurationChange}
                  onLoadedMetadata={handleDurationChange}
                />
              )}

              {isAudio && (
                <div className="absolute inset-0 z-0 flex flex-col items-center justify-center bg-background-secondary/40 gap-2xs">
                  <span className="text-2xl">🎵</span>
                  <span className="text-[10px] text-text-muted font-mono">{mediaTitle}</span>
                  <audio
                    key={normalizedPath}
                    ref={audioRef}
                    src={toLocalFileUrl(normalizedPath)}
                    loop={playback.isLooping}
                    muted={elementMuted}
                    preload="auto"
                    onTimeUpdate={handleTimeUpdate}
                    onDurationChange={handleDurationChange}
                    onLoadedMetadata={handleDurationChange}
                  />
                </div>
              )}

              {isImage && (
                <div
                  className="absolute inset-0 z-0 bg-center bg-cover"
                  style={{
                    backgroundImage: `url(${toLocalFileUrl(normalizedPath)})`
                  }}
                />
              )}

              {renderTextContent()}
            </div>
          </div>

          {(isVideo || isAudio) && (
            <div
              className="flex flex-col gap-2xs mt-2xs shrink-0"
              data-testid="media-preview-transport"
            >
              <div className="flex items-center gap-xs">
                <span className="text-[8px] font-mono text-text-muted select-none w-8 text-right">
                  {formatTime(playback.currentTime)}
                </span>
                {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: native range for media scrubber */}
                <input
                  type="range"
                  min={0}
                  max={playback.duration || 100}
                  value={playback.currentTime}
                  onChange={handleSeek}
                  className="flex-1 h-[3px] rounded-lg appearance-none cursor-pointer bg-white/10 accent-action-primary focus:outline-none"
                  style={{
                    background: `linear-gradient(to right, var(--color-action-primary, #6366f1) 0%, var(--color-action-primary, #6366f1) ${playback.duration ? (playback.currentTime / playback.duration) * 100 : 0}%, rgba(255,255,255,0.1) ${playback.duration ? (playback.currentTime / playback.duration) * 100 : 0}%, rgba(255,255,255,0.1) 100%)`
                  }}
                />
                <span className="text-[8px] font-mono text-text-muted select-none w-8">
                  {formatTime(playback.duration)}
                </span>
              </div>

              <div className="flex items-center justify-center gap-sm mt-3xs">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleLoopToggle}
                  title={playback.isLooping ? 'Disable Loop' : 'Enable Loop'}
                  className={`h-auto min-h-0 [&_svg]:size-[unset] bg-transparent border-0 cursor-pointer p-xs flex items-center justify-center rounded hover:bg-background-secondary transition-all active:scale-90 ${
                    playback.isLooping
                      ? 'text-action-primary font-bold'
                      : 'text-text-muted hover:text-text-primary'
                  }`}
                >
                  <Repeat size={12} weight="bold" />
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleSkipBack}
                  title="Skip back 10s"
                  className="h-auto min-h-0 [&_svg]:size-[unset] text-text-secondary hover:text-action-primary bg-transparent border-0 cursor-pointer p-xs flex items-center justify-center rounded hover:bg-background-secondary transition-all active:scale-90"
                >
                  <SkipBack size={14} weight="fill" />
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handlePlayPause}
                  title={playback.isPlaying ? 'Pause' : 'Play'}
                  className="h-7 min-h-0 [&_svg]:size-[unset] w-7 rounded-full bg-action-primary hover:bg-action-primary-hover active:bg-action-primary-active text-white flex items-center justify-center shadow cursor-pointer border-0 active:scale-90 transition-all"
                >
                  {playback.isPlaying ? (
                    <Pause size={12} weight="fill" />
                  ) : (
                    <Play size={12} weight="fill" />
                  )}
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleSkipForward}
                  title="Skip forward 10s"
                  className="h-auto min-h-0 [&_svg]:size-[unset] text-text-secondary hover:text-action-primary bg-transparent border-0 cursor-pointer p-xs flex items-center justify-center rounded hover:bg-background-secondary transition-all active:scale-90"
                >
                  <SkipForward size={14} weight="fill" />
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleMuteToggle}
                  title={
                    sameMediaIsLive
                      ? playback.isMuted
                        ? 'Unmute Live'
                        : 'Mute Live'
                      : playback.isMuted
                        ? 'Unmute'
                        : 'Mute'
                  }
                  className="h-auto min-h-0 [&_svg]:size-[unset] text-text-secondary hover:text-action-primary bg-transparent border-0 cursor-pointer p-xs flex items-center justify-center rounded hover:bg-background-secondary transition-all active:scale-90"
                >
                  {playback.isMuted ? (
                    <SpeakerSimpleSlash size={12} weight="bold" />
                  ) : (
                    <SpeakerSimpleHigh size={12} weight="bold" />
                  )}
                </Button>
              </div>
              {sameMediaIsLive && (
                <p className="text-[8px] text-text-muted text-center mt-3xs">
                  Controls apply to Live output · workspace preview is silent while live
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
