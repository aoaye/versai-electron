import { lyricPage, lyricSteps } from '../../../../shared/lyricPages'
import React from 'react'
import {
  useOutputStore,
  usePresentationStore,
  useMediaStore,
  useSettingsStore,
  useServiceFlowStore,
  useScriptureHistoryStore
} from '../../stores'
import { selectPreviewSlides } from '../../stores/previewSlides'
import { GoLiveButton, MediaTransport } from './MonitorControls'
import { useMonitorSize } from './useMonitorSize'
import { ArrowClockwise, ArrowCounterClockwise } from '@phosphor-icons/react'
import { Button, SegmentedControl } from '../ui'
import { LiveRenderer } from './LiveRenderer'
import { OutputManager } from './OutputManager'
import { computeOutputMonitorLayout } from './outputMonitorLayout'
import { usePresentLive } from '../../live/usePresentLive'
import { restoreLastClearedLive } from '../../live/clearLiveText'
import { extractScripturePassageKey } from '../../../../shared/liveSuggestions/passageHistory'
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
import { classifyMediaPath, mediaPathsMatch } from '../../../../shared/mediaPath'
import { fitAspectBox, resolveOutputAspectRatio } from '../../../../shared/outputAspectRatio'

export const OutputPreview: React.FC = () => {
  const {
    isBlackout,
    isLogoOnly,
    isClear,
    isFrozen,
    frozenSnapshot,
    lastClearedLive,
    liveOutputText
  } = useOutputStore()
  const {
    transientPreviewSlides,
    activeSlideId,
    liveSlides,
    liveSlideId,
    lyricStep,
    previewSource
  } = usePresentationStore()
  const countdownDisplay = useStageRuntimeStore((s) => s.countdownDisplay)
  const isTimerActive = countdownDisplay.isActive
  const countdownTimeLeft = countdownDisplay.secondsLeft
  const activeId = useServiceFlowStore((s) => s.activeId)
  const captured = useServiceFlowStore((s) => s.liveItem)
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

  const previousPassage = useScriptureHistoryStore((s) => s.previousPassage)
  const preStagedNextRef = useScriptureHistoryStore((s) => s.preStagedNextRef)
  const goBackToPreviousPassage = useScriptureHistoryStore((s) => s.goBackToPreviousPassage)
  const scriptureFollowAlongMode = useSettingsStore((s) => s.scriptureFollowAlongMode)

  const previewSourceIsStale = Boolean(
    previewSource &&
    isPreviewSourceStale(previewSource, previewSource ? previewSourceRevision : null)
  )

  const handleRefreshPreviewSource = (): void => {
    setIsRefreshingPreview(true)
    void refreshPreviewFromSource().finally(() => setIsRefreshingPreview(false))
  }

  // LiveRenderer owns decoder cleanup. A staging monitor must stay on the
  // preview clock, even when it occupies the usual live monitor slot.
  const handleFollowerLoadedMetadata = (
    e: React.SyntheticEvent<HTMLVideoElement | HTMLAudioElement>,
    role: 'preview' | 'live'
  ): void => {
    const el = e.currentTarget
    const live = role === 'live'
    const clock = live ? livePlayback : playback
    el.loop = !clock.clip && clock.isLooping
    el.muted = !live || muteLiveMonitor || clock.isMuted
    try {
      el.currentTime = clock.currentTime
    } catch {
      /* Media without a seekable range. */
    }
    if (Number.isFinite(el.duration) && el.duration > 0 && clock.duration !== el.duration) {
      const update = live ? setLivePlayback : setPlayback
      update({ duration: el.duration })
    }
    if (clock.isPlaying && el.paused) void el.play().catch(() => {})
    else if (!clock.isPlaying && !el.paused) el.pause()
  }

  const handleLiveTime = (event: React.SyntheticEvent<HTMLMediaElement>): void => {
    // When the preview moves on to another clip there is no longer a shared master.
    const el = event.currentTarget
    const state = useMediaStore.getState()
    if (
      !mediaPathsMatch(state.liveBackgroundMedia, effectiveLiveBackgroundMedia) ||
      mediaPathsMatch(state.previewBackgroundMedia, state.liveBackgroundMedia) ||
      el.seeking
    )
      return
    if (
      el.ended ||
      (state.livePlayback.clip &&
        el.paused &&
        (el.currentTime >= state.livePlayback.clip.end - 0.001 || state.livePlayback.clip.rewind))
    )
      setLivePlayback({ currentTime: el.currentTime, isPlaying: false })
    else if (state.livePlayback.isPlaying && !el.paused && Number.isFinite(el.currentTime))
      setLivePlayback({ currentTime: el.currentTime })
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
  const originalLiveOutputText = holdFrozen ? frozenSnapshot.liveOutputText : liveOutputText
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

  const project = (slide: (typeof slides)[number] | undefined, step: number): typeof slide =>
    slide?.alternateLyrics && outputs?.audience
      ? lyricPage(slide, outputs.audience, step, lyricSteps(slide, outputs))
      : slide
  const activePreviewSlide = project(
    slides.find((slide) => slide.id === activeSlideId),
    0
  )
  const activeLiveSlide = project(
    effectiveLiveSlides.find((slide) => slide.id === effectiveLiveSlideId),
    lyricStep
  )
  const effectiveLiveOutputText = activeLiveSlide?.alternateLyrics
    ? activeLiveSlide.text
    : originalLiveOutputText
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
          : 'bg-status-live'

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
  const liveItem =
    captured?.id === liveId
      ? captured
      : liveId
        ? items.find((item) => item.id === liveId)
        : undefined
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

  const { ref: stageRef, size: stageSize } = useMonitorSize()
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
  const monitorClass =
    'relative flex max-w-full items-center justify-center overflow-hidden rounded-md border bg-black text-center'
  const commonPayload = {
    isTimerActive,
    countdownTimeLeft,
    defaultTransition,
    defaultTransitionDuration,
    scriptureVerseLayout,
    churchLogoPath,
    defaultPresentationFont,
    translationDisplay: resolvedTranslationDisplay,
    profile: audienceProfile
  }

  const showDirectStaging = isDirectLive && isFrozen
  const singleMonitorSlide = showDirectStaging ? activePreviewSlide : activeLiveSlide
  const singleMonitorText = showDirectStaging ? activePreviewText : effectiveLiveOutputText
  const singleMonitorIsScripture = showDirectStaging ? isPreviewScripture : isLiveScripture
  const singleMonitorBgMedia = showDirectStaging
    ? previewBackgroundMedia
    : effectiveLiveBackgroundMedia
  const singleMonitorTemplate = showDirectStaging ? previewTemplate : liveTemplate

  const duplicateBackChip = (() => {
    // Only collapse Back into Restore when both actions target Live directly.
    if (!isDirectLive || isFrozen || !lastClearedLive || !previousPassage) return false
    const clearedSlide = lastClearedLive.liveSlides.find(
      (s) => s.id === lastClearedLive.liveSlideId
    )
    if (!clearedSlide) return false
    const clearedKey = extractScripturePassageKey(clearedSlide)?.key
    if (!clearedKey) return false
    const prevKey = previousPassage.passageKey
    return (
      lastClearedLive.liveSlideId === previousPassage.activeSlideId &&
      clearedKey.bookKey === prevKey.bookKey &&
      clearedKey.chapter === prevKey.chapter &&
      clearedKey.verseStart === prevKey.verseStart &&
      clearedKey.verseEnd === prevKey.verseEnd &&
      (clearedKey.translationId ?? '') === (prevKey.translationId ?? '')
    )
  })()

  return (
    <div className="flex h-full flex-col select-none bg-background-elevated">
      <div className="flex shrink-0 justify-center border-b border-border-subtle px-2 py-1.5">
        <SegmentedControl
          fullWidth
          className="max-w-[320px] [&_button]:px-1"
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
        className={`flex-1 p-2 flex ${isSideBySide ? 'flex-row items-center justify-center-safe' : 'flex-col items-center justify-center-safe'} bg-background-secondary/40 gap-2 overflow-auto min-h-0`}
      >
        {/* Top / Left: Preview Display (hidden in Direct Live single-monitor mode) */}
        {!isDirectLive && (
          <>
            <div
              className={`${isSideBySide ? 'flex-1 min-w-0' : 'w-full shrink-0'} flex flex-col items-center`}
            >
              <div className="w-full text-center mb-2xs flex flex-col items-center gap-2xs">
                <span className="text-xs font-semibold text-text-primary">Preview</span>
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
                className={`${monitorClass} border-border`}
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
                    ...commonPayload,
                    template: previewTemplate,
                    playback: { ...playback, isMuted: true }
                  }}
                  liveVideoRef={previewVideoRef}
                  liveAudioRef={previewAudioRef}
                  compact
                  onMediaLoadedMetadata={(e) => handleFollowerLoadedMetadata(e, 'preview')}
                />
                {isPreviewMediaActive && (
                  <span className="pointer-events-none absolute bottom-1 left-1 rounded bg-black/80 px-1.5 text-[10px] text-white">
                    Media Preview controls playback
                  </span>
                )}
              </div>
            </div>

            {/* Center: Transition Action (hidden in Direct Live single-monitor mode) */}
            <div className={`${isSideBySide ? 'shrink-0' : 'w-full shrink-0'} flex justify-center`}>
              <GoLiveButton
                onClick={handleGoLive}
                ready={Boolean(activePreviewSlide || previewBackgroundMedia || isFrozen)}
              />
            </div>
          </>
        )}

        {/* Bottom / Right: Live Display (or Staging when Frozen in Direct Live) */}
        <div
          className={`${isSideBySide ? 'flex-1 min-w-0' : 'w-full shrink-0'} flex flex-col items-center`}
        >
          <div className="w-full text-center mb-2xs flex items-center justify-center gap-2xs">
            <span className={`h-1.5 w-1.5 rounded-full ${liveDotClass}`} />
            <span className="text-xs font-semibold text-text-primary">
              {showDirectStaging ? 'Staging' : 'Live'}
            </span>
            {!showDirectStaging && (isBlackout || isLogoOnly || isFrozen) && (
              <span className="text-[11px] font-medium text-text-secondary">
                {isBlackout ? 'Blackout' : isLogoOnly ? 'Logo' : 'On hold'}
              </span>
            )}
            {showDirectStaging && (
              <span
                data-testid="live-staging-badge"
                className="text-[11px] font-semibold text-text-secondary"
              >
                Audience Frozen
              </span>
            )}
          </div>
          <div
            data-testid="live-monitor-box"
            style={monitorBoxStyle}
            className={`${monitorClass} @container/monitor group/monitor ${liveRingClass}`}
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
                ...commonPayload,
                template: singleMonitorTemplate,
                playback: showDirectStaging ? { ...playback, isMuted: true } : livePlayback
              }}
              liveVideoRef={liveVideoRef}
              liveAudioRef={liveAudioRef}
              compact
              muteProgramAudio={showDirectStaging || muteLiveMonitor}
              onMediaLoadedMetadata={(e) =>
                handleFollowerLoadedMetadata(e, showDirectStaging ? 'preview' : 'live')
              }
              onMediaTimeUpdate={showDirectStaging ? undefined : handleLiveTime}
            />

            {/* Clear mode — blank live area indicator (local only, not on audience display) */}
            {!showDirectStaging && isClear && !isBlackout && !isLogoOnly && (
              <span className="absolute z-20 rounded bg-black/80 px-2 py-1 text-[11px] font-medium text-white">
                Output Cleared
              </span>
            )}

            {!showDirectStaging && isLiveMediaActive && (
              <MediaTransport
                compact
                playback={livePlayback}
                onPlayPause={toggleLivePlaybackPlaying}
                onSeek={seekLivePlayback}
                onMute={toggleLivePlaybackMuted}
                onLoop={toggleLivePlaybackLooping}
              />
            )}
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
      {(previousPassage ||
        lastClearedLive ||
        (preStagedNextRef && scriptureFollowAlongMode === 'pre-stage')) && (
        <div
          className="shrink-0 px-xs py-1 border-t border-border/60 flex items-center justify-center gap-xs flex-wrap"
          data-testid="passage-history-bar"
        >
          {lastClearedLive && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              data-testid="restore-cleared-live-chip"
              title={`Restore ${lastClearedLive.label}`}
              onClick={() => restoreLastClearedLive()}
              className="h-6 px-2 text-[11px] font-medium border border-border text-text-secondary hover:text-text-primary gap-1"
            >
              <ArrowCounterClockwise className="h-3 w-3 shrink-0" aria-hidden />
              <span>Restore {lastClearedLive.label}</span>
            </Button>
          )}
          {previousPassage && !duplicateBackChip && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              data-testid="passage-history-back-chip"
              title={`Return to ${previousPassage.referenceLabel}`}
              onClick={() => goBackToPreviousPassage()}
              className="h-6 px-2 text-[11px] font-medium border border-border text-text-secondary hover:text-text-primary gap-1"
            >
              <ArrowCounterClockwise className="h-3 w-3 shrink-0" aria-hidden />
              <span>Back to {previousPassage.referenceLabel}</span>
            </Button>
          )}
          {preStagedNextRef && scriptureFollowAlongMode === 'pre-stage' && (
            <span
              data-testid="follow-along-prestaged-badge"
              className="inline-flex items-center rounded-sm bg-accent/15 px-1.5 py-0.5 text-[10px] font-medium text-accent"
              title={`Next verse (${preStagedNextRef}) is staged in Preview`}
            >
              Next ready: {preStagedNextRef}
            </span>
          )}
        </div>
      )}
      <OutputManager />
    </div>
  )
}
