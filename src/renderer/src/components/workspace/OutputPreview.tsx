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
import { Button, SegmentedControl } from '../ui'
import { LiveRenderer } from './LiveRenderer'
import { OutputManager } from './OutputManager'
import { computeOutputMonitorLayout } from './outputMonitorLayout'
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
import { resolveProgramAudioMuteFlags } from '../../outputs/audioOwner'
import {
  hasNavigatedAwayFromFrozen,
  unfreezeAndGoLive,
  unfreezeReturnToOnAir
} from '../../outputs/freezeOutput'
import { classifyMediaPath } from '../../../../shared/mediaPath'
import { formatDurationSeconds } from '../../../../shared/timeFormat'
import { fitAspectBox, resolveOutputAspectRatio } from '../../../../shared/outputAspectRatio'

const formatTime = (seconds: number): string => formatDurationSeconds(seconds, { padMinutes: true })

export const OutputPreview: React.FC = () => {
  const { isBlackout, isLogoOnly, isClear, isFrozen, frozenSnapshot, liveOutputText } =
    useOutputStore()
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
    livePlayback,
    setPlayback,
    setLivePlayback,
    seekLivePlayback,
    toggleLivePlaybackPlaying,
    toggleLivePlaybackMuted,
    toggleLivePlaybackLooping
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

  // Release preview follower decoders on path clear/change / unmount (VRS-068)
  React.useEffect(() => {
    const video = previewVideoRef.current
    const audio = previewAudioRef.current
    return () => {
      releaseMediaElement(video)
      releaseMediaElement(audio)
    }
  }, [previewBackgroundMedia])

  const handleFollowerLoadedMetadata = (
    e: React.SyntheticEvent<HTMLVideoElement | HTMLAudioElement>,
    role: 'preview' | 'live'
  ): void => {
    const el = e.currentTarget

    if (role === 'live') {
      el.loop = livePlayback.isLooping
      el.muted = Boolean(muteLiveMonitor || livePlayback.isMuted)
      try {
        el.currentTime = livePlayback.currentTime
      } catch {
        /* ignore */
      }
      if (el.duration && !Number.isNaN(el.duration)) {
        setLivePlayback({ duration: el.duration })
      }
      if (livePlayback.isPlaying) {
        el.play().catch(console.error)
      } else {
        el.pause()
      }
      return
    }

    el.loop = playback.isLooping
    el.muted = true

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
    toggleLivePlaybackPlaying()
  }

  const handleLiveMuteToggle = (e: React.MouseEvent): void => {
    e.stopPropagation()
    toggleLivePlaybackMuted()
  }

  const handleLiveLoopToggle = (e: React.MouseEvent): void => {
    e.stopPropagation()
    toggleLivePlaybackLooping()
  }

  const handleLiveSeek = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const val = parseFloat(e.target.value)
    seekLivePlayback(val)
  }

  const {
    defaultTransition,
    defaultTransitionDuration,
    scriptureVerseLayout,
    churchLogoPath,
    defaultPresentationFont,
    outputAspectRatio,
    outputs,
    displayTemplates,
    displayTemplateAssignments,
    secondaryTranslationId,
    audioRouting,
    presentationMode,
    updateSettings
  } = useSettingsStore()
  const isDirectLive = presentationMode === 'direct-live'
  const openOutputWindows = useOutputStore((s) => s.openOutputWindows)
  const activeRoutingProfile = audioRouting?.profiles.find(
    (p) => p.id === audioRouting.activeProfileId
  )
  const { muteLiveMonitor } = resolveProgramAudioMuteFlags({
    openOutputWindows,
    audioRoutingEnabled: Boolean(activeRoutingProfile?.enabled),
    streamBackgroundMode: outputs?.stream?.backgroundMode
  })

  const holdFrozen = isFrozen && frozenSnapshot !== null
  const effectiveLiveSlides = holdFrozen ? frozenSnapshot.liveSlides : liveSlides
  const effectiveLiveSlideId = holdFrozen ? frozenSnapshot.liveSlideId : liveSlideId
  const effectiveLiveOutputText = holdFrozen ? frozenSnapshot.liveOutputText : liveOutputText
  const effectiveLiveBackgroundMedia = holdFrozen
    ? frozenSnapshot.liveBackgroundMedia
    : liveBackgroundMedia
  const navigatedAwayWhileFrozen =
    isFrozen &&
    hasNavigatedAwayFromFrozen({
      frozenSnapshot,
      activeServiceId: activeId,
      activeSlideId
    })

  const activePreviewSlide = slides.find((slide) => slide.id === activeSlideId)
  const activeLiveSlide = effectiveLiveSlides.find((slide) => slide.id === effectiveLiveSlideId)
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
        : isFrozen
          ? 'border-sky-400/60 ring-1 ring-sky-400/30'
          : 'border-status-live/40 ring-1 ring-status-live/20'

  const liveDotClass = isBlackout
    ? 'bg-status-recording'
    : isLogoOnly
      ? 'bg-action-accent'
      : isClear
        ? 'bg-status-warning'
        : isFrozen
          ? 'bg-sky-400'
          : 'bg-status-live animate-pulse'

  const handleGoLive = (): void => {
    if (isFrozen) {
      unfreezeAndGoLive()
      return
    }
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
  const liveContentType: DisplayContentType = holdFrozen
    ? (frozenSnapshot.liveContentType ??
      resolveContentTypeForCue({
        slide: activeLiveSlide
      }))
    : resolveContentTypeForCue({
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

  const liveMediaKind = classifyMediaPath(effectiveLiveBackgroundMedia)
  const isLiveVideo = liveMediaKind === 'video'
  const isLiveAudio = liveMediaKind === 'audio'
  const isLiveMediaActive =
    !isBlackout && effectiveLiveBackgroundMedia && (isLiveVideo || isLiveAudio)

  const previewMediaKind = classifyMediaPath(previewBackgroundMedia)
  const isPreviewVideo = previewMediaKind === 'video'
  const isPreviewAudio = previewMediaKind === 'audio'
  const isPreviewMediaActive = previewBackgroundMedia && (isPreviewVideo || isPreviewAudio)

  const stageRef = React.useRef<HTMLDivElement | null>(null)
  const [stageSize, setStageSize] = React.useState<{ width: number; height: number }>({
    width: 0,
    height: 0
  })

  React.useEffect(() => {
    const el = stageRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const update = (): void => {
      const rect = el.getBoundingClientRect()
      const w = Math.round(rect.width)
      const h = Math.round(rect.height)
      setStageSize((prev) =>
        prev.width === w && prev.height === h ? prev : { width: w, height: h }
      )
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const resolvedAspectRatio = resolveOutputAspectRatio(outputAspectRatio)
  const monitorLayout = computeOutputMonitorLayout({
    width: stageSize.width,
    height: stageSize.height,
    singleMonitor: isDirectLive,
    aspectRatio: resolvedAspectRatio.ratio,
    hasExtraPreviewHeader: Boolean(
      (showPreviewAlignmentChip && previewAlignmentStatus) || previewSourceIsStale
    )
  })
  const fallbackBox = fitAspectBox({
    maxWidth: 260,
    maxHeight: 220,
    ratio: resolvedAspectRatio.ratio
  })
  const isSideBySide = !isDirectLive && monitorLayout?.mode === 'side-by-side'
  const monitorBoxStyle: React.CSSProperties = monitorLayout
    ? { width: monitorLayout.monitorWidth, height: monitorLayout.monitorHeight }
    : {
        width: fallbackBox.width,
        height: fallbackBox.height,
        aspectRatio: resolvedAspectRatio.cssAspectRatio
      }
  const monitorBoxSizeClass = monitorLayout
    ? 'transition-[width,height] duration-150 ease-out'
    : 'max-w-full'

  const showDirectStaging = isDirectLive && isFrozen
  const singleMonitorSlide = showDirectStaging ? activePreviewSlide : activeLiveSlide
  const singleMonitorText = showDirectStaging ? activePreviewText : effectiveLiveOutputText
  const singleMonitorIsScripture = showDirectStaging ? isPreviewScripture : isLiveScripture
  const singleMonitorBgMedia = showDirectStaging
    ? previewBackgroundMedia
    : effectiveLiveBackgroundMedia
  const singleMonitorTemplate = showDirectStaging ? previewTemplate : liveTemplate

  return (
    <div className="flex flex-col h-full bg-background select-none animate-fade-in">
      <div className="px-sm py-2xs border-b border-border-subtle flex items-center justify-between gap-xs shrink-0">
        <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
          Output Mode
        </span>
        <SegmentedControl
          aria-label="Presentation mode quick toggle"
          size="sm"
          value={presentationMode}
          onChange={(value) => {
            void updateSettings({
              presentationMode: value === 'direct-live' ? 'direct-live' : 'preview-live'
            })
          }}
          items={[
            { id: 'preview-live', label: 'Preview & Live' },
            { id: 'direct-live', label: 'Direct Live' }
          ]}
        />
      </div>
      <div
        ref={stageRef}
        data-testid="output-monitors-stage"
        data-layout-mode={monitorLayout?.mode ?? 'stacked'}
        className={`flex-1 p-sm flex ${isSideBySide ? 'flex-row items-center justify-center' : 'flex-col items-center justify-center'} bg-background-secondary/40 gap-sm overflow-y-auto min-h-0`}
      >
        {/* Top / Left: Preview Display (hidden in Direct Live single-monitor mode) */}
        {!isDirectLive && (
          <>
            <div
              className={`${isSideBySide ? 'flex-1 min-w-0' : 'w-full shrink-0'} flex flex-col items-center`}
            >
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
                      <ArrowClockwise
                        size={10}
                        className={isRefreshingPreview ? 'animate-spin' : ''}
                      />
                      Refresh
                    </Button>
                  </div>
                ) : null}
              </div>
              <div
                data-testid="preview-monitor-box"
                style={monitorBoxStyle}
                className={`${monitorBoxSizeClass} bg-black border border-border rounded-md relative flex items-center justify-center shadow-inner text-center overflow-hidden`}
              >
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

            {/* Center: Transition Action (hidden in Direct Live single-monitor mode) */}
            <div className={`${isSideBySide ? 'shrink-0' : 'w-full shrink-0'} flex justify-center`}>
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
          </>
        )}

        {/* Bottom / Right: Live Display (or Staging when Frozen in Direct Live) */}
        <div
          className={`${isSideBySide ? 'flex-1 min-w-0' : 'w-full shrink-0'} flex flex-col items-center`}
        >
          <div className="w-full text-center mb-2xs flex items-center justify-center gap-2xs">
            <span className={`h-1.5 w-1.5 rounded-full ${liveDotClass}`} />
            <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
              {showDirectStaging ? 'Staging' : 'Live'}
            </span>
            {isFrozen && (
              <span
                data-testid="live-frozen-badge"
                className="px-1.5 py-[1px] rounded bg-sky-500/20 border border-sky-400/50 text-[9px] font-bold uppercase tracking-wider text-sky-300"
              >
                FROZEN
              </span>
            )}
            {showDirectStaging && (
              <span
                data-testid="live-staging-badge"
                className="text-[9px] font-semibold text-sky-300/90"
              >
                Audience Frozen
              </span>
            )}
          </div>
          <div
            data-testid="live-monitor-box"
            style={monitorBoxStyle}
            className={`${monitorBoxSizeClass} bg-black border rounded-md relative flex items-center justify-center shadow-inner text-center overflow-hidden transition-all duration-fast ${liveRingClass}`}
          >
            <LiveRenderer
              payload={{
                isBlackout: showDirectStaging ? false : isBlackout,
                isLogoOnly: showDirectStaging ? false : isLogoOnly,
                isClear: showDirectStaging ? false : isClear,
                activeLiveSlide: singleMonitorSlide,
                liveOutputText: singleMonitorText,
                isLiveScripture: singleMonitorIsScripture,
                liveBackgroundMedia: singleMonitorBgMedia,
                isTimerActive,
                countdownTimeLeft,
                defaultTransition,
                defaultTransitionDuration,
                scriptureVerseLayout,
                churchLogoPath,
                defaultPresentationFont,
                translationDisplay: resolvedTranslationDisplay,
                template: singleMonitorTemplate,
                profile: audienceProfile,
                playback: showDirectStaging ? { ...playback, isMuted: true } : livePlayback
              }}
              liveVideoRef={liveVideoRef}
              liveAudioRef={liveAudioRef}
              compact
              muteProgramAudio={muteLiveMonitor}
              onMediaLoadedMetadata={(e) => handleFollowerLoadedMetadata(e, 'live')}
            />

            {/* Clear mode — blank live area indicator (local only, not on audience display) */}
            {isClear && !isBlackout && !isLogoOnly && (
              <span className="absolute z-40 text-[9px] text-status-warning/40 font-semibold uppercase tracking-wider">
                Output Cleared
              </span>
            )}

            {isFrozen && !isBlackout && !isLogoOnly && !isClear && (
              <div className="absolute top-1.5 right-1.5 z-40 px-1.5 py-[1px] rounded bg-sky-500/85 text-[9px] font-bold uppercase tracking-wider text-white pointer-events-none shadow-xs">
                Frozen
              </div>
            )}

            {!showDirectStaging && isLiveMediaActive && (
              <div className="absolute bottom-[10px] left-xs right-xs z-30 bg-black/85 backdrop-blur-xs px-sm py-[4px] flex items-center justify-between gap-xs text-white opacity-0 hover:opacity-100 transition-opacity duration-normal rounded border border-white/10">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleLivePlayPause}
                  className="h-auto p-0 text-white hover:text-action-primary hover:bg-transparent"
                  aria-label={livePlayback.isPlaying ? 'Pause' : 'Play'}
                >
                  {livePlayback.isPlaying ? (
                    <Pause size={10} weight="fill" />
                  ) : (
                    <Play size={10} weight="fill" />
                  )}
                </Button>

                {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: native range input has no primitive */}
                <input
                  type="range"
                  min={0}
                  max={livePlayback.duration || 100}
                  value={livePlayback.currentTime}
                  onChange={handleLiveSeek}
                  className="flex-1 h-[3px] rounded-lg appearance-none cursor-pointer bg-white/20 accent-action-primary focus:outline-none"
                  style={{
                    background: `linear-gradient(to right, var(--color-action-primary, #6366f1) 0%, var(--color-action-primary, #6366f1) ${livePlayback.duration ? (livePlayback.currentTime / livePlayback.duration) * 100 : 0}%, rgba(255,255,255,0.2) ${livePlayback.duration ? (livePlayback.currentTime / livePlayback.duration) * 100 : 0}%, rgba(255,255,255,0.2) 100%)`
                  }}
                />

                <span className="text-[7px] font-mono text-white/70 select-none">
                  {formatTime(Math.round(livePlayback.currentTime))}/
                  {formatTime(Math.round(livePlayback.duration))}
                </span>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleLiveMuteToggle}
                  className="h-auto p-0 text-white hover:text-action-primary hover:bg-transparent"
                  aria-label={livePlayback.isMuted ? 'Unmute' : 'Mute'}
                >
                  {livePlayback.isMuted ? (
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
                    livePlayback.isLooping
                      ? 'text-action-primary'
                      : 'text-white/40 hover:text-white'
                  }`}
                  aria-label={livePlayback.isLooping ? 'Disable loop' : 'Enable loop'}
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
          {navigatedAwayWhileFrozen && (
            <div
              data-testid="frozen-unfreeze-actions"
              className="mt-1.5 flex items-center justify-center gap-xs flex-wrap"
            >
              <Button
                type="button"
                variant="primary"
                size="xs"
                onClick={() => unfreezeAndGoLive()}
                className="h-6 px-xs text-[10px] font-semibold"
              >
                Unfreeze &amp; Go Live
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => unfreezeReturnToOnAir()}
                className="h-6 px-xs text-[10px] font-semibold border border-border text-text-secondary hover:text-text-primary"
              >
                Return to On-Air
              </Button>
            </div>
          )}
        </div>
      </div>
      <OutputManager />
    </div>
  )
}
