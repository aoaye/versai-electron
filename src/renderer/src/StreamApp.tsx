import React, { useEffect, useState, useRef } from 'react'
import { StreamPayload } from '../../shared/types'
import { motion, AnimatePresence } from 'framer-motion'
import { toLocalFileUrl } from '../../shared/utils'
import { resolveOutputLogoSrc } from './utils/outputBranding'
import { PanelErrorBoundary } from './components/ui'
import { releaseMediaElement } from './utils/releaseMediaElement'
import { SlideStageContent } from './components/workspace/SlideStageContent'
import { OutputModeOverlays } from './components/workspace/OutputModeOverlays'
import { useMediaPlaybackFollower } from './hooks/useMediaPlaybackFollower'
import { getSlideStageContentProps, shouldRenderSlideContent } from './utils/outputRenderGuards'

export default function StreamApp(): React.JSX.Element {
  const [payload, setPayload] = useState<StreamPayload | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    if (!window.api?.stream) return

    const unsubscribe = window.api.stream.onSyncPayload((newPayload) => {
      setPayload(newPayload)
    })

    return () => unsubscribe()
  }, [])

  useMediaPlaybackFollower(videoRef, payload?.playback, {
    enabled: Boolean(payload?.liveBackgroundMedia)
  })

  useEffect(() => {
    const el = videoRef.current
    return () => releaseMediaElement(el)
  }, [payload?.liveBackgroundMedia])

  if (!payload) {
    return (
      <div className="w-screen h-screen bg-transparent flex flex-col items-center justify-center p-8">
        <span className="text-white/50 font-sans tracking-widest uppercase text-xl font-bold bg-black/50 p-4 rounded backdrop-blur">
          VersAI Stream Output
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
    liveBackgroundMedia,
    profile,
    churchLogoPath,
    defaultPresentationFont,
    template,
    playback
  } = payload

  const { backgroundMode, customBackgroundColor } = profile
  const bodyRegion = template.regions.find((r) => r.role === 'body' && r.visible)
  const isLowerThirdTemplate = Boolean(bodyRegion && bodyRegion.y >= 50)
  const logoSrc = resolveOutputLogoSrc(churchLogoPath)

  const bgStyle: React.CSSProperties = { backgroundColor: 'transparent' }
  if (backgroundMode === 'black') bgStyle.backgroundColor = '#000000'
  else if (backgroundMode === 'chroma') bgStyle.backgroundColor = '#00ff00'
  else if (backgroundMode === 'custom') bgStyle.backgroundColor = customBackgroundColor || '#000000'
  else if (backgroundMode === 'theme' && !liveBackgroundMedia) bgStyle.backgroundColor = '#1e293b'

  const renderBackgroundMedia = (): React.JSX.Element | null => {
    if (backgroundMode !== 'theme') return null
    if (!liveBackgroundMedia) return null

    const norm = liveBackgroundMedia.replace(/\\/g, '/').toLowerCase()
    const isVideo = /\.(mp4|webm|mov|ogg)$/i.test(norm)

    if (isVideo) {
      return (
        <video
          key={liveBackgroundMedia}
          ref={videoRef}
          src={toLocalFileUrl(liveBackgroundMedia)}
          className="absolute inset-0 z-0 w-full h-full object-cover"
          playsInline
        />
      )
    }

    return (
      <div
        className="absolute inset-0 z-0 w-full h-full bg-cover bg-center"
        style={{ backgroundImage: `url(${toLocalFileUrl(liveBackgroundMedia)})` }}
      />
    )
  }

  const showSlideContent = shouldRenderSlideContent({
    isBlackout,
    isLogoOnly,
    isClear,
    liveOutputText,
    activeLiveSlide
  })

  return (
    <PanelErrorBoundary
      area="displays"
      variant="output"
      resetKey={`${activeLiveSlide?.id ?? ''}|${liveOutputText}|${isBlackout}|${isClear}|${isLogoOnly}|${liveBackgroundMedia ?? ''}|${template.id}|${churchLogoPath ?? ''}`}
    >
      <div className="w-screen h-screen overflow-hidden relative font-sans" style={bgStyle}>
        {renderBackgroundMedia()}

        <AnimatePresence mode="wait">
          {showSlideContent ? (
            <motion.div
              key={activeLiveSlide?.id || liveOutputText}
              initial={{ opacity: 0, y: isLowerThirdTemplate ? 20 : 0 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: isLowerThirdTemplate ? 20 : 0 }}
              transition={{ duration: 0.3 }}
              className="absolute inset-0 z-10 flex flex-col items-center justify-center"
            >
              <SlideStageContent
                {...getSlideStageContentProps({
                  activeLiveSlide,
                  liveOutputText,
                  isLiveScripture,
                  template,
                  defaultPresentationFont,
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
            </motion.div>
          ) : null}
        </AnimatePresence>

        <OutputModeOverlays isBlackout={isBlackout} isLogoOnly={isLogoOnly} logoSrc={logoSrc} />
      </div>
    </PanelErrorBoundary>
  )
}
