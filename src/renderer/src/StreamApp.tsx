import React, { useEffect, useState, useRef } from 'react'
import { StreamPayload } from '../../shared/types'
import { motion, AnimatePresence } from 'framer-motion'
import { toLocalFileUrl } from '../../shared/utils'
import { getPresentationFontClass, resolveOutputLogoSrc } from './utils/outputBranding'
import { PanelErrorBoundary } from './components/ui'
import { releaseMediaElement } from './utils/releaseMediaElement'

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

  useEffect(() => {
    // Sync media playback
    if (payload?.liveBackgroundMedia && payload.playback && videoRef.current) {
      const el = videoRef.current
      const { isPlaying, currentTime, isMuted, isLooping } = payload.playback

      el.muted = isMuted
      el.loop = isLooping

      try {
        if (Math.abs(el.currentTime - currentTime) > 0.5) {
          el.currentTime = currentTime
        }
      } catch {
        // ignore
      }

      if (isPlaying && el.paused) {
        el.play().catch(() => {})
      } else if (!isPlaying && !el.paused) {
        el.pause()
      }
    }
  }, [payload?.playback, payload?.liveBackgroundMedia])

  // Release stream video decoder on path clear/change / unmount (VRS-068)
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
    defaultPresentationFont
  } = payload

  const { layout, backgroundMode, customBackgroundColor } = profile
  const logoSrc = resolveOutputLogoSrc(churchLogoPath)
  const presentationFontClass = getPresentationFontClass(defaultPresentationFont)

  // Determine Background Render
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

  const renderContent = (): React.JSX.Element | null => {
    if (isBlackout) {
      return <div className="absolute inset-0 z-50 bg-black" />
    }

    if (isLogoOnly) {
      return (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black">
          <img
            src={logoSrc}
            alt="Logo"
            className="max-w-[70%] max-h-[60%] object-contain drop-shadow-[0_2px_12px_rgba(255,255,255,0.15)]"
            draggable={false}
          />
        </div>
      )
    }

    if (isClear || (!liveOutputText && !activeLiveSlide?.text)) {
      return null
    }

    const textToShow = activeLiveSlide?.text || liveOutputText || ''

    if (layout === 'lower-third') {
      let mainText = textToShow
      let subtitle = ''

      if (isLiveScripture) {
        const parts = textToShow.split('\n\n')
        subtitle = parts[0] || ''
        mainText = parts.slice(1).join('\n\n') || ''
      }

      return (
        <div className="absolute bottom-[5%] left-[5%] right-[5%] z-20 flex flex-col items-center justify-end">
          <div className="bg-black/75 backdrop-blur-md border border-white/10 rounded-lg p-6 max-w-5xl w-full text-center shadow-2xl">
            {subtitle && (
              <span className="block text-action-primary font-bold uppercase tracking-wider text-2xl mb-2">
                {subtitle}
              </span>
            )}
            <span
              className={`block text-white font-semibold text-5xl leading-snug drop-shadow-md ${presentationFontClass}`}
            >
              {mainText}
            </span>
          </div>
        </div>
      )
    }

    // Default Full Screen Layout
    return (
      <div className="absolute inset-0 z-20 flex flex-col items-center justify-center p-16">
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
      resetKey={`${activeLiveSlide?.id ?? ''}|${liveOutputText}|${isBlackout}|${isClear}|${isLogoOnly}|${liveBackgroundMedia ?? ''}|${layout}|${churchLogoPath ?? ''}`}
    >
      <div className="w-screen h-screen overflow-hidden relative font-sans" style={bgStyle}>
        {renderBackgroundMedia()}

        <AnimatePresence mode="wait">
          <motion.div
            key={activeLiveSlide?.id || liveOutputText}
            initial={{ opacity: 0, y: layout === 'lower-third' ? 20 : 0 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: layout === 'lower-third' ? 20 : 0 }}
            transition={{ duration: 0.3 }}
            className="absolute inset-0"
          >
            {renderContent()}
          </motion.div>
        </AnimatePresence>
      </div>
    </PanelErrorBoundary>
  )
}
