import React, { useEffect, useState } from 'react'
import { StagePayload } from '../../shared/types'
import { Clock } from '@phosphor-icons/react'
import { resolveOutputLogoSrc } from './utils/outputBranding'
import { PanelErrorBoundary } from './components/ui'
import { SlideStageContent } from './components/workspace/SlideStageContent'
import { OutputModeOverlays } from './components/workspace/OutputModeOverlays'
import { getSlideStageContentProps, shouldRenderSlideContent } from './utils/outputRenderGuards'

export default function StageApp(): React.JSX.Element {
  const [payload, setPayload] = useState<StagePayload | null>(null)
  const [time, setTime] = useState<Date>(new Date())

  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000)
    return () => clearInterval(timer)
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
    isClear,
    isLogoOnly,
    liveOutputText,
    isLiveScripture,
    activeLiveSlide,
    isTimerActive,
    countdownTimeLeft,
    playback,
    churchLogoPath,
    defaultPresentationFont,
    scriptureFont,
    scriptureLayout,
    profile
  } = payload

  const logoSrc = resolveOutputLogoSrc(churchLogoPath)

  const renderTopBar = (): React.JSX.Element => {
    const formattedTime = time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    let timerDisplay: React.JSX.Element | null = null

    if (isTimerActive && countdownTimeLeft !== undefined) {
      const isNegative = countdownTimeLeft < 0
      const absTime = Math.abs(countdownTimeLeft)
      const m = Math.floor(absTime / 60)
      const s = absTime % 60
      const formattedTimer = `${isNegative ? '+' : ''}${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`

      timerDisplay = (
        <div
          className={`font-mono font-bold text-4xl ${isNegative ? 'text-status-warning' : 'text-action-primary'}`}
        >
          {formattedTimer}
        </div>
      )
    }

    return (
      <div className="absolute top-0 left-0 right-0 p-8 flex items-start justify-between z-50 bg-gradient-to-b from-black/80 to-transparent h-32">
        <div className="flex flex-col gap-2">{timerDisplay}</div>
        <div className="flex items-center gap-3 text-white/50 text-4xl font-mono font-bold">
          <Clock weight="bold" className="text-white/30" />
          {formattedTime}
        </div>
      </div>
    )
  }

  const renderMainContent = (): React.JSX.Element | null => {
    if (
      playback?.duration &&
      playback.duration > 0 &&
      !liveOutputText &&
      !isLiveScripture &&
      !activeLiveSlide?.text
    ) {
      const remaining = Math.max(0, playback.duration - (playback.currentTime || 0))
      const m = Math.floor(remaining / 60)
      const s = Math.floor(remaining % 60)

      return (
        <div className="w-full h-full flex flex-col items-center justify-center">
          <span className="text-white/50 text-3xl font-bold uppercase tracking-wider mb-4">
            Video Playing
          </span>
          <span className="text-white font-mono text-8xl font-bold text-shadow-xl">
            {m.toString().padStart(2, '0')}:{s.toString().padStart(2, '0')}
          </span>
        </div>
      )
    }

    if (
      !shouldRenderSlideContent({
        isBlackout,
        isLogoOnly,
        isClear,
        liveOutputText,
        activeLiveSlide
      })
    ) {
      return null
    }

    return (
      <div className="w-full h-full flex flex-col items-center justify-center">
        <SlideStageContent
          {...getSlideStageContentProps({
            activeLiveSlide,
            liveOutputText,
            isLiveScripture,
            scriptureLayout,
            scriptureFont,
            defaultPresentationFont,
            profile,
            playback: playback
              ? {
                  isPlaying: playback.isPlaying,
                  currentTime: playback.currentTime,
                  isMuted: playback.isMuted,
                  isLooping: playback.isLooping
                }
              : undefined
          })}
        />
      </div>
    )
  }

  return (
    <PanelErrorBoundary
      area="displays"
      variant="output"
      resetKey={`${activeLiveSlide?.id ?? ''}|${liveOutputText}|${isBlackout}|${isClear}|${isLogoOnly}|${countdownTimeLeft ?? ''}`}
    >
      <div className="w-screen h-screen bg-black overflow-hidden relative font-sans">
        {renderTopBar()}
        <div className="absolute inset-0 pt-32 pb-8">{renderMainContent()}</div>
        <OutputModeOverlays isBlackout={isBlackout} isLogoOnly={isLogoOnly} logoSrc={logoSrc} />
      </div>
    </PanelErrorBoundary>
  )
}
