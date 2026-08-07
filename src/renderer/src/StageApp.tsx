import React, { useEffect, useState } from 'react'
import { StagePayload } from '../../shared/types'
import { Clock } from '@phosphor-icons/react'
import { getPresentationFontClass, resolveOutputLogoSrc } from './utils/outputBranding'
import { PanelErrorBoundary } from './components/ui'

export default function StageApp(): React.JSX.Element {
  const [payload, setPayload] = useState<StagePayload | null>(null)
  const [time, setTime] = useState<Date>(new Date())

  useEffect(() => {
    // Update local clock every second so it ticks smoothly between IPC updates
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
    defaultPresentationFont
  } = payload

  const logoSrc = resolveOutputLogoSrc(churchLogoPath)
  const presentationFontClass = getPresentationFontClass(defaultPresentationFont)

  // Top Bar: Clock + Timer (if active)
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

  // Determine what to show in main area
  const renderMainContent = (): React.JSX.Element | null => {
    if (isBlackout) {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center bg-black">
          <span className="text-status-recording/30 text-2xl tracking-widest uppercase font-bold">
            Blackout Mode
          </span>
        </div>
      )
    }

    if (isLogoOnly) {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center bg-black">
          <img
            src={logoSrc}
            alt="Logo"
            className="max-w-[50%] max-h-[40%] object-contain drop-shadow-[0_2px_12px_rgba(255,255,255,0.15)]"
            draggable={false}
          />
        </div>
      )
    }

    if (isClear) {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center bg-black">
          <span className="text-status-warning/30 text-2xl tracking-widest uppercase font-bold">
            Output Cleared
          </span>
        </div>
      )
    }

    // Media Playback Info (if playing a video)
    if (playback?.duration && playback.duration > 0 && !liveOutputText && !isLiveScripture) {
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

    // Standard Slide Text
    const textToShow = activeLiveSlide?.text || liveOutputText || ''

    if (!textToShow) {
      return null
    }

    return (
      <div className="w-full h-full flex flex-col items-center justify-center p-16">
        <div
          className={`text-white font-bold text-6xl leading-tight text-center whitespace-pre-line drop-shadow-[0_4px_8px_rgba(0,0,0,0.8)] ${presentationFontClass}`}
        >
          {textToShow}
        </div>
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
      </div>
    </PanelErrorBoundary>
  )
}
