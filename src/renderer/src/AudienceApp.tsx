import { useEffect, useState, useRef } from 'react'
import type { AudiencePayload } from '../../shared/types'
import { LiveRenderer } from './components/workspace/LiveRenderer'

export default function AudienceApp(): React.JSX.Element {
  const [payload, setPayload] = useState<AudiencePayload | null>(null)

  const liveVideoRef = useRef<HTMLVideoElement | null>(null)
  const liveAudioRef = useRef<HTMLAudioElement | null>(null)

  useEffect(() => {
    // Listen for payload updates from the main process
    const removeListener = window.api.audience?.onSyncPayload((newPayload) => {
      setPayload(newPayload)
    })

    return () => {
      if (removeListener) removeListener()
    }
  }, [])

  if (!payload) {
    return (
      <div className="w-screen h-screen bg-black flex items-center justify-center">
        <span className="text-white/20 font-sans text-xl">Awaiting presentation data...</span>
      </div>
    )
  }

  return (
    <div className="w-screen h-screen bg-black overflow-hidden m-0 p-0">
      <LiveRenderer
        payload={payload}
        liveVideoRef={liveVideoRef}
        liveAudioRef={liveAudioRef}
        className="w-full h-full"
      />
    </div>
  )
}
