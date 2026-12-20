import { ClipEditor } from './ClipEditor'
import { followClip } from '../../../../shared/clip'
import React, { useRef, useEffect, useCallback } from 'react'
import { GoLiveButton, MediaTransport } from './MonitorControls'
import { useMonitorSize } from './useMonitorSize'
import { MusicNotes, X } from '@phosphor-icons/react'
import { ProjectSlide } from '../../../../shared/types'
import { toLocalFileUrl } from '../../../../shared/utils'
import { classifyMediaPath, mediaPathsMatch } from '../../../../shared/mediaPath'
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
  const { ref: frameSlotRef, size: slotSize } = useMonitorSize()
  useAudioRoutingMediaAttach(videoRef, mediaPath)
  useAudioRoutingMediaAttach(audioRef, mediaPath)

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

  const sameMediaIsLive = mediaPathsMatch(liveBackgroundMedia, normalizedPath)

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
    const el = getActiveElement()
    if (!el) return
    if (!playback.clip) {
      el.volume = 1
      return
    }
    return followClip(el, playback.clip, playback.isLooping, () =>
      setPlayback({ isPlaying: false })
    )
  }, [playback.clip, playback.isLooping, mediaPath, getActiveElement, setPlayback])
  // Apply play/pause, loop, and mute to the master element (not currentTime every tick)
  useEffect(() => {
    const el = getActiveElement()
    if (!el) return

    el.loop = !playback.clip && playback.isLooping
    el.muted = elementMuted

    if (playback.isPlaying && el.paused) {
      el.play().catch((err) => {
        if (
          el !== getActiveElement() ||
          !useMediaStore.getState().playback.isPlaying ||
          err?.name === 'AbortError'
        )
          return
        console.warn('Autoplay blocked: forcing muted fallback.', err)
        el.muted = true
        setPlayback({ isMuted: true })
        el.play().catch(console.error)
      })
    } else if (!playback.isPlaying && !el.paused) {
      el.pause()
    }
  }, [
    playback.clip,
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
      const target = useMediaStore.getState().playback.currentTime
      if (el.currentTime !== target) {
        el.currentTime = target
      }
    } catch {
      /* metadata may not be ready yet */
    }
  }, [playback.seekEpoch, getActiveElement, mediaPath])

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

  const handleSeek = (seconds: number): void => {
    seekPlayback(seconds)
  }

  const defaultPresentationFont = useSettingsStore((s) => s.defaultPresentationFont)
  const outputAspectRatio = useSettingsStore((s) => s.outputAspectRatio)
  const resolvedAspectRatio = resolveOutputAspectRatio(outputAspectRatio)
  const frameBox = fitAspectBox({
    maxWidth: slotSize.width > 0 ? slotSize.width : 420,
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
        <span
          title={mediaTitle}
          className="min-w-0 flex-1 truncate text-sm font-semibold text-text-primary"
        >
          {mediaTitle}
        </span>
        {!sameMediaIsLive && (isAudio || isVideo) && (
          <ClipEditor clip={playback.clip} duration={playback.duration} />
        )}
        {sameMediaIsLive && <span className="text-xs font-semibold text-status-live">Live</span>}
        <GoLiveButton onClick={onGoLive} />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onClose}
          title="Exit Preview"
          aria-label="Exit Preview"
          className="size-7 shrink-0 p-0"
        >
          <X size={15} />
        </Button>
      </div>

      <div className="flex-1 min-h-0 flex flex-col items-center justify-center p-md bg-background-secondary/50 overflow-hidden">
        <div className="w-full h-full min-h-0 flex flex-col justify-center gap-xs">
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
              className="relative max-w-full max-h-full bg-black border border-border rounded-lg flex items-center justify-center  overflow-hidden"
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
                  <MusicNotes size={32} className="text-white" aria-hidden />
                  <span className="max-w-full truncate px-3 text-xs text-white">{mediaTitle}</span>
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
            <MediaTransport
              playback={playback}
              sameMediaIsLive={sameMediaIsLive}
              onPlayPause={togglePlaybackPlaying}
              onLoop={togglePlaybackLooping}
              onMute={togglePlaybackMuted}
              onSeek={handleSeek}
            />
          )}
        </div>
      </div>
    </div>
  )
}
