import { TestPattern } from './components/workspace/TestPattern'
import { useEffect, useState, useRef } from 'react'
import type { AudiencePayload } from '../../shared/types'
import { LiveRenderer } from './components/workspace/LiveRenderer'
import { PanelErrorBoundary } from './components/ui'

export default function AudienceApp(): React.JSX.Element {
  const [payload, setPayload] = useState<AudiencePayload | null>(null)

  const liveVideoRef = useRef<HTMLVideoElement | null>(null)
  const liveAudioRef = useRef<HTMLAudioElement | null>(null)

  useEffect(() => {
    const removeListener = window.api.audience?.onSyncPayload((newPayload) => {
      setPayload(newPayload)
    })

    return () => {
      if (removeListener) removeListener()
    }
  }, [])

  if (payload?.testUntil && payload.isBlackout)
    return <TestPattern role="Audience" until={payload.testUntil} />
  if (!payload) {
    return (
      <div className="w-screen h-screen bg-black flex items-center justify-center">
        <span className="text-white/20 font-sans text-xl">Awaiting presentation data...</span>
      </div>
    )
  }

  return (
    <div className="w-screen h-screen bg-black overflow-hidden m-0 p-0">
      <PanelErrorBoundary
        area="displays"
        variant="output"
        resetKey={`${payload.activeLiveSlide?.id ?? ''}|${payload.liveOutputText ?? ''}|${payload.isBlackout}|${payload.isClear}|${payload.isLogoOnly}`}
      >
        <LiveRenderer
          publicLayers
          payload={payload}
          liveVideoRef={liveVideoRef}
          liveAudioRef={liveAudioRef}
          muteProgramAudio={Boolean(payload.muteProgramAudio)}
          className="w-full h-full"
        />
      </PanelErrorBoundary>
    </div>
  )
}
