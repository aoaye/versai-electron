import { TestPattern } from './components/workspace/TestPattern'
import React, { useEffect, useState, useRef } from 'react'
import type { StreamPayload } from '../../shared/types'
import { LiveRenderer } from './components/workspace/LiveRenderer'
import { PanelErrorBoundary } from './components/ui'

export default function StreamApp(): React.JSX.Element {
  const [payload, setPayload] = useState<StreamPayload | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  useEffect(() => {
    if (!window.api?.stream) return

    const unsubscribe = window.api.stream.onSyncPayload((newPayload) => {
      setPayload(newPayload)
    })

    return () => unsubscribe()
  }, [])

  if (payload?.testUntil && payload.isBlackout)
    return <TestPattern role="Stream" until={payload.testUntil} />
  if (!payload) {
    return (
      <div className="w-screen h-screen bg-transparent flex flex-col items-center justify-center p-8">
        <span className="text-white/50 font-sans tracking-widest uppercase text-xl font-bold bg-black/50 p-4 rounded backdrop-blur">
          VersAI Stream Output
        </span>
      </div>
    )
  }

  return (
    <div className="w-screen h-screen overflow-hidden">
      <PanelErrorBoundary
        area="displays"
        variant="output"
        resetKey={`${payload.activeLiveSlide?.id ?? ''}|${payload.liveOutputText ?? ''}|${payload.isBlackout}|${payload.isClear}|${payload.isLogoOnly}`}
      >
        <LiveRenderer
          publicLayers
          payload={{
            ...payload,
            defaultTransition: 'fade',
            defaultTransitionDuration: 300,
            liveBackgroundMedia:
              payload.profile.backgroundMode === 'theme' ? payload.liveBackgroundMedia : ''
          }}
          liveVideoRef={videoRef}
          liveAudioRef={audioRef}
          muteProgramAudio={Boolean(payload.muteProgramAudio)}
        />
      </PanelErrorBoundary>
    </div>
  )
}
