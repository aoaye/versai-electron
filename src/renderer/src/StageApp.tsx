import React, { useEffect, useState } from 'react'
import { StagePayload } from '../../shared/types'
import { resolveOutputLogoSrc } from './utils/outputBranding'
import { PanelErrorBoundary } from './components/ui'
import { OutputModeOverlays } from './components/workspace/OutputModeOverlays'
import { StageProfileCompositor } from './components/stage/StageProfileCompositor'
import { createLegacyStageConfidenceProfile } from '../../shared/stageProfiles'
import type { WidgetDataResult } from '../../shared/stageProfiles'

function formatServiceElapsed(ms: number): string {
  const totalSec = Math.floor(Math.max(0, ms) / 1000)
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  return h > 0
    ? `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
    : `${m}:${s.toString().padStart(2, '0')}`
}

export default function StageApp(): React.JSX.Element {
  const [payload, setPayload] = useState<StagePayload | null>(null)
  const [time, setTime] = useState<Date>(new Date())
  const [serviceElapsedMs, setServiceElapsedMs] = useState<number | null>(null)

  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])

  // Stage-local ServiceClock poll — does not rebuild Audience/Stream payloads.
  useEffect(() => {
    let cancelled = false
    const tick = async (): Promise<void> => {
      try {
        const res = await window.api?.serviceClock?.getSnapshot?.()
        if (cancelled) return
        const ms =
          res && typeof res === 'object' && 'success' in res && res.success && res.data
            ? (res.data.serviceMs ?? null)
            : null
        setServiceElapsedMs(typeof ms === 'number' ? ms : null)
      } catch {
        if (!cancelled) setServiceElapsedMs(null)
      }
    }
    void tick()
    const id = setInterval(() => void tick(), 1000)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [])

  useEffect(() => {
    if (!window.api?.stage) return

    const unsubscribe = window.api.stage.onSyncPayload((newPayload) => {
      setPayload(newPayload)
      if (newPayload.currentTime) {
        setTime(new Date(newPayload.currentTime))
      }
    })

    return () => unsubscribe()
  }, [])

  if (!payload) {
    return (
      <div className="w-screen h-screen bg-black flex items-center justify-center">
        <span className="text-white/20 font-sans tracking-widest uppercase text-2xl font-bold">
          VersAI Stage
        </span>
      </div>
    )
  }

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

  const liveWidgetData = { ...widgetData }
  for (const widget of profile.widgets) {
    if (widget.type === 'wall_clock') {
      liveWidgetData[widget.id] = {
        status: 'live',
        value: time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      } satisfies WidgetDataResult
    }
    if (widget.type === 'service_elapsed') {
      liveWidgetData[widget.id] =
        serviceElapsedMs == null
          ? ({ status: 'empty' } satisfies WidgetDataResult)
          : ({
              status: 'live',
              value: formatServiceElapsed(serviceElapsedMs)
            } satisfies WidgetDataResult)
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
        {/* Pre-176 chrome: gradient top band behind clock/countdown widgets */}
        <div
          className="pointer-events-none absolute top-0 left-0 right-0 h-32 z-10 bg-gradient-to-b from-black/80 to-transparent"
          aria-hidden
        />
        <StageProfileCompositor
          profile={profile}
          widgetData={liveWidgetData}
          activeLiveSlide={mediaOnly ? undefined : activeLiveSlide}
          liveOutputText={mediaOnly ? '' : liveOutputText}
          isLiveScripture={mediaOnly ? false : isLiveScripture}
          template={template}
          defaultPresentationFont={defaultPresentationFont}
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
              {(() => {
                const remaining = Math.max(0, playback.duration - (playback.currentTime || 0))
                const m = Math.floor(remaining / 60)
                const s = Math.floor(remaining % 60)
                return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
              })()}
            </span>
          </div>
        ) : null}
        <OutputModeOverlays isBlackout={isBlackout} isLogoOnly={isLogoOnly} logoSrc={logoSrc} />
      </div>
    </PanelErrorBoundary>
  )
}
