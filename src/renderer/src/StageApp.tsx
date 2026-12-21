import { TestPattern } from './components/workspace/TestPattern'
import React, { useEffect, useState } from 'react'
import { StagePayload } from '../../shared/types'
import { resolveOutputLogoSrc } from './utils/outputBranding'
import { PanelErrorBoundary } from './components/ui'
import { OutputModeOverlays } from './components/workspace/OutputModeOverlays'
import { StageProfileCompositor } from './components/stage/StageProfileCompositor'
import {
  createLegacyStageConfidenceProfile,
  selectServiceElapsed,
  selectWallClock
} from '../../shared/stageProfiles'
import { formatDurationSeconds } from '../../shared/timeFormat'

export default function StageApp(): React.JSX.Element {
  const [payload, setPayload] = useState<StagePayload | null>(null)
  const [time, setTime] = useState<Date>(new Date())
  const [routeId] = useState(
    () => new URLSearchParams(window.location.search).get('routeId') ?? 'route:primary'
  )

  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!window.api?.stage) return

    const unsubscribe = window.api.stage.onSyncPayload((newPayload) => {
      if (newPayload.routeId && newPayload.routeId !== routeId) return
      setPayload(newPayload)
      if (newPayload.currentTime) {
        setTime(new Date(newPayload.currentTime))
      }
    })

    return () => unsubscribe()
  }, [routeId])

  if (payload?.testUntil && payload.isBlackout)
    return <TestPattern role="Stage" until={payload.testUntil} />
  if (!payload) {
    return (
      <div className="w-screen h-screen bg-black flex items-center justify-center">
        <span className="text-white/20 font-sans tracking-widest uppercase text-2xl font-bold">
          VersAI Stage{routeId !== 'route:primary' ? ` · ${routeId}` : ''}
        </span>
      </div>
    )
  }

  const serviceElapsedMs = payload.serviceElapsedMs ?? null

  const {
    isBlackout,
    isLogoOnly,
    isClear,
    liveOutputText,
    isLiveScripture,
    activeLiveSlide,
    countdownTimeLeft,
    playback,
    churchLogoPath,
    defaultPresentationFont,
    template,
    stageProfile,
    widgetData
  } = payload

  const logoSrc = resolveOutputLogoSrc(churchLogoPath)
  const profile = stageProfile ?? createLegacyStageConfidenceProfile()

  const selectorCtx = {
    liveSlideId: '',
    liveSlides: [],
    currentTime: time,
    isTimerActive: false,
    now: time,
    serviceElapsedMs
  }
  const liveWidgetData = { ...widgetData }
  for (const widget of profile.widgets) {
    if (widget.type === 'wall_clock') {
      liveWidgetData[widget.id] = selectWallClock(selectorCtx)
    }
    if (widget.type === 'service_elapsed') {
      liveWidgetData[widget.id] = selectServiceElapsed(selectorCtx)
    }
  }

  const mediaOnly =
    Boolean(playback?.duration && playback.duration > 0) &&
    !liveOutputText &&
    !isLiveScripture &&
    !activeLiveSlide?.text

  return (
    <PanelErrorBoundary
      area="displays"
      variant="output"
      resetKey={`${activeLiveSlide?.id ?? ''}|${liveOutputText}|${isBlackout}|${isClear}|${isLogoOnly}|${countdownTimeLeft ?? ''}|${profile.id}|${profile.revision}`}
    >
      <div className="relative w-screen h-screen bg-black">
        <StageProfileCompositor
          profile={profile}
          widgetData={liveWidgetData}
          activeLiveSlide={mediaOnly ? undefined : activeLiveSlide}
          liveOutputText={mediaOnly ? '' : liveOutputText}
          isLiveScripture={mediaOnly ? false : isLiveScripture}
          template={template}
          defaultPresentationFont={defaultPresentationFont}
          translationDisplay={payload.translationDisplay}
          isBlackout={isBlackout}
          isLogoOnly={isLogoOnly}
          isClear={isClear || mediaOnly}
          playback={
            playback
              ? {
                  isPlaying: playback.isPlaying,
                  currentTime: playback.currentTime,
                  isMuted: playback.isMuted,
                  isLooping: playback.isLooping
                }
              : undefined
          }
        />
        {mediaOnly && playback ? (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center pointer-events-none pt-32">
            <span className="text-white/50 text-3xl font-bold uppercase tracking-wider mb-4">
              Video Playing
            </span>
            <span className="text-white font-mono text-8xl font-bold">
              {formatDurationSeconds(
                Math.max(
                  0,
                  (playback.clip?.end ?? playback.duration) - (playback.currentTime || 0)
                ),
                {
                  padMinutes: true
                }
              )}
            </span>
          </div>
        ) : null}
        {!isBlackout && !isLogoOnly && payload.stageNotice?.text ? (
          <div
            data-testid="stage-notice-pill"
            role="status"
            aria-live="polite"
            className={`absolute top-4 left-1/2 -translate-x-1/2 z-30 pointer-events-none px-4 py-1.5 rounded-full text-sm font-medium shadow-lg border backdrop-blur-sm ${
              payload.stageNotice.tone === 'warning'
                ? 'bg-amber-950/90 border-amber-400/60 text-amber-100'
                : 'bg-zinc-900/90 border-white/20 text-white'
            }`}
          >
            {payload.stageNotice.text}
          </div>
        ) : null}
        <OutputModeOverlays isBlackout={isBlackout} isLogoOnly={isLogoOnly} logoSrc={logoSrc} />
      </div>
    </PanelErrorBoundary>
  )
}
