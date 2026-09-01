import React from 'react'
import {
  useOutputStore,
  usePresentationStore,
  useMediaStore,
  useSettingsStore,
  useServiceFlowStore
} from '../../stores'
import { selectPreviewSlides } from '../../stores/previewSlides'
import {
  Play,
  Pause,
  Repeat,
  SpeakerSimpleHigh,
  SpeakerSimpleSlash,
  ArrowClockwise
} from '@phosphor-icons/react'
import { Button } from '../ui'
import { LiveRenderer } from './LiveRenderer'
import { OutputManager } from './OutputManager'
import { releaseMediaElement } from '../../utils/releaseMediaElement'
import { usePresentLive } from '../../live/usePresentLive'
import {
  getCurrentPreviewRevision,
  isPreviewSourceStale,
  refreshPreviewFromSource
} from '../../documents/documentPresentationBridge'
import { resolveTranslationDisplay } from '../../../../shared/translationSelection'
import { isScriptureSlide } from '../../../../shared/scriptureSlide'
import { findDegradedSecondaryStatus } from '../../../../shared/scriptureAlignment'
import {
  resolveDisplayTemplate,
  resolveContentTypeForCue
} from '../../../../shared/displayTemplates'
import type { DisplayContentType } from '../../../../shared/displayTemplates'
import { AlignmentStatusChip } from './AlignmentStatusChip'
import { useStageRuntimeStore } from '../../stores/stageRuntimeStore'

const formatTime = (seconds: number): string => {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
}

export const OutputPreview: React.FC = () => {
  const { isBlackout, isLogoOnly, isClear, liveOutputText } = useOutputStore()
  const { transientPreviewSlides, activeSlideId, liveSlides, liveSlideId, previewSource } =
    usePresentationStore()
  const countdownDisplay = useStageRuntimeStore((s) => s.countdownDisplay)
  const isTimerActive = countdownDisplay.isActive
  const countdownTimeLeft = countdownDisplay.secondsLeft
  const activeId = useServiceFlowStore((s) => s.activeId)
  const liveId = useServiceFlowStore((s) => s.liveId)
  const items = useServiceFlowStore((s) => s.items)
  const slidesByItemId = useServiceFlowStore((s) => s.slidesByItemId)
  const slides = React.useMemo(
    () => selectPreviewSlides(transientPreviewSlides, activeId, slidesByItemId),
    [transientPreviewSlides, activeId, slidesByItemId]
  )
  const { presentPreview } = usePresentLive()
  const {
    previewBackgroundMedia,
    liveBackgroundMedia,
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
  const [previewSourceRevision, setPreviewSourceRevision] = React.useState<string | null>(null)
  const [isRefreshingPreview, setIsRefreshingPreview] = React.useState(false)

  React.useEffect(() => {
    if (!previewSource) return
    let cancelled = false
    void getCurrentPreviewRevision(previewSource).then((revision) => {
      if (!cancelled) setPreviewSourceRevision(revision)
    })
    return () => {
      cancelled = true
    }
  }, [previewSource])

  const previewSourceIsStale = Boolean(
    previewSource &&
    isPreviewSourceStale(previewSource, previewSource ? previewSourceRevision : null)
  )

  const handleRefreshPreviewSource = (): void => {
    setIsRefreshingPreview(true)
    void refreshPreviewFromSource().finally(() => setIsRefreshingPreview(false))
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

  // Release preview follower decoders on path clear/change / unmount (VRS-068)
  React.useEffect(() => {
    const video = previewVideoRef.current
    const audio = previewAudioRef.current
    return () => {
      releaseMediaElement(video)
      releaseMediaElement(audio)
    }
  }, [previewBackgroundMedia])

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
    [playback.isPlaying, playback.isLooping, playback.isMuted, playback.currentTime]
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

  // Live follows the shared clock only when preview and live are the same media.
  // Otherwise live runs independently so previewing another clip does not hijack program.
  React.useEffect(() => {
    const previewNorm = previewBackgroundMedia.replace(/\\/g, '/').toLowerCase()
    const liveNorm = liveBackgroundMedia.replace(/\\/g, '/').toLowerCase()
    const synced = !!previewNorm && !!liveNorm && previewNorm === liveNorm
    const el = getLiveActiveMediaElement()

    if (synced) {
      syncFollower(el, { forceMuted: false, forceSeek: true })
      return
    }

    if (!el) return
    el.loop = true
    if (el.paused) {
      el.play().catch(() => {})
    }
  }, [
    syncFollower,
    getLiveActiveMediaElement,
    liveBackgroundMedia,
    previewBackgroundMedia,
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
    const previewNorm = previewBackgroundMedia.replace(/\\/g, '/').toLowerCase()
    const liveNorm = liveBackgroundMedia.replace(/\\/g, '/').toLowerCase()
    const synced = !!previewNorm && !!liveNorm && previewNorm === liveNorm

    if (role === 'live' && !synced) {
      // Independent program media — do not bind to the preview clock
      el.loop = true
      el.muted = playback.isMuted
      el.play().catch(() => {})
      return
    }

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
    scriptureVerseLayout,
    churchLogoPath,
    defaultPresentationFont,
    outputs,
    displayTemplates,
    displayTemplateAssignments,
    secondaryTranslationId
  } = useSettingsStore()

  const activePreviewSlide = slides.find((slide) => slide.id === activeSlideId)
  const activeLiveSlide = liveSlides.find((slide) => slide.id === liveSlideId)
  const activePreviewText = activePreviewSlide?.text || ''

  const isPreviewScripture = isScriptureSlide(activePreviewSlide)
  const isLiveScripture = isScriptureSlide(activeLiveSlide)
  const previewAlignmentStatus = findDegradedSecondaryStatus(slides)
  const showPreviewAlignmentChip = previewAlignmentStatus != null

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

  const handleGoLive = (): void => {
    presentPreview()
  }

  const audienceProfile = outputs?.audience || {
    id: 'audience' as const,
    backgroundMode: 'theme' as const,
    translationDisplay: 'primary' as const
  }
  const resolvedTranslationDisplay = resolveTranslationDisplay(
    audienceProfile.translationDisplay,
    Boolean(secondaryTranslationId)
  )
  const previewItem = activeId ? items.find((item) => item.id === activeId) : undefined
  const liveItem = liveId ? items.find((item) => item.id === liveId) : undefined
  const previewContentType: DisplayContentType = resolveContentTypeForCue({
    itemType: previewItem?.type,
    slide: activePreviewSlide
  })
  const liveContentType: DisplayContentType = resolveContentTypeForCue({
    itemType: liveItem?.type,
    slide: activeLiveSlide
  })
  const previewTemplate = resolveDisplayTemplate({
    templates: displayTemplates,
    assignments: displayTemplateAssignments,
    outputId: 'audience',
    slide: activePreviewSlide,
    contentType: previewContentType
  })
  const liveTemplate = resolveDisplayTemplate({
    templates: displayTemplates,
    assignments: displayTemplateAssignments,
    outputId: 'audience',
    slide: activeLiveSlide,
    contentType: liveContentType
  })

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
          <div className="w-full text-center mb-2xs flex flex-col items-center gap-2xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
              Preview
            </span>
            {showPreviewAlignmentChip && previewAlignmentStatus ? (
              <AlignmentStatusChip status={previewAlignmentStatus} />
            ) : null}
            {previewSourceIsStale ? (
              <div className="flex items-center gap-xs text-[10px] text-status-warning">
                <span>Preview source changed</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-auto px-xs py-0 text-[10px] text-action-primary"
                  disabled={isRefreshingPreview}
                  onClick={handleRefreshPreviewSource}
                >
                  <ArrowClockwise size={10} className={isRefreshingPreview ? 'animate-spin' : ''} />
                  Refresh
                </Button>
              </div>
            ) : null}
          </div>
          <div className="w-full max-w-[260px] aspect-video bg-black border border-border rounded-md relative flex items-center justify-center shadow-inner text-center overflow-hidden">
            {/* Same compositor as Live / Audience — only the cue bus differs */}
            <LiveRenderer
              payload={{
                isBlackout: false,
                isLogoOnly: false,
                isClear: false,
                activeLiveSlide: activePreviewSlide,
                liveOutputText: activePreviewText,
                isLiveScripture: isPreviewScripture,
                liveBackgroundMedia: previewBackgroundMedia,
                isTimerActive,
                countdownTimeLeft,
                defaultTransition,
                defaultTransitionDuration,
                scriptureVerseLayout,
                churchLogoPath,
                defaultPresentationFont,
                translationDisplay: resolvedTranslationDisplay,
                template: previewTemplate,
                profile: audienceProfile,
                playback: { ...playback, isMuted: true }
              }}
              liveVideoRef={previewVideoRef}
              liveAudioRef={previewAudioRef}
              compact
              onMediaLoadedMetadata={(e) => handleFollowerLoadedMetadata(e, 'preview')}
            />
            <div className="absolute bottom-[2px] left-[4px] text-[7px] text-text-muted/40 font-mono z-20 pointer-events-none">
              {isPreviewMediaActive ? 'MIRROR · CONTROLS IN MEDIA PREVIEW' : 'PREVIEW ONLY'}
            </div>
          </div>
        </div>

        {/* Center: Transition Action */}
        <div className="w-full flex justify-center shrink-0">
          <Button
            variant="primary"
            size="sm"
            onClick={handleGoLive}
            className="flex items-center gap-xs px-md py-xs text-[10px] font-bold h-auto shadow-md hover:shadow-lg active:scale-95"
          >
            <Play size={12} weight="fill" />
            <span>Go Live</span>
          </Button>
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
                scriptureVerseLayout,
                churchLogoPath,
                defaultPresentationFont,
                translationDisplay: resolvedTranslationDisplay,
                template: liveTemplate,
                profile: audienceProfile,
                playback
              }}
              liveVideoRef={liveVideoRef}
              liveAudioRef={liveAudioRef}
              compact
              onMediaLoadedMetadata={(e) => handleFollowerLoadedMetadata(e, 'live')}
            />

            {/* Clear mode — blank live area indicator (local only, not on audience display) */}
            {isClear && !isBlackout && !isLogoOnly && (
              <span className="absolute z-40 text-[9px] text-status-warning/40 font-semibold uppercase tracking-wider">
                Output Cleared
              </span>
            )}

            {isLiveMediaActive && (
              <div className="absolute bottom-[10px] left-xs right-xs z-30 bg-black/85 backdrop-blur-xs px-sm py-[4px] flex items-center justify-between gap-xs text-white opacity-0 hover:opacity-100 transition-opacity duration-normal rounded border border-white/10">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleLivePlayPause}
                  className="h-auto p-0 text-white hover:text-action-primary hover:bg-transparent"
                  aria-label={playback.isPlaying ? 'Pause' : 'Play'}
                >
                  {playback.isPlaying ? (
                    <Pause size={10} weight="fill" />
                  ) : (
                    <Play size={10} weight="fill" />
                  )}
                </Button>

                {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: native range input has no primitive */}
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

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleLiveMuteToggle}
                  className="h-auto p-0 text-white hover:text-action-primary hover:bg-transparent"
                  aria-label={playback.isMuted ? 'Unmute' : 'Mute'}
                >
                  {playback.isMuted ? (
                    <SpeakerSimpleSlash size={10} weight="bold" />
                  ) : (
                    <SpeakerSimpleHigh size={10} weight="bold" />
                  )}
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleLiveLoopToggle}
                  className={`h-auto p-0 hover:bg-transparent ${
                    playback.isLooping ? 'text-action-primary' : 'text-white/40 hover:text-white'
                  }`}
                  aria-label={playback.isLooping ? 'Disable loop' : 'Enable loop'}
                >
                  <Repeat size={10} weight="bold" />
                </Button>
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
