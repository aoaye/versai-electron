import React from 'react'
import { AnimatePresence, motion } from 'framer-motion'

export interface OutputModeOverlaysProps {
  isBlackout: boolean
  isLogoOnly: boolean
  logoSrc: string
  animate?: boolean
}

export function OutputModeOverlays({
  isBlackout,
  isLogoOnly,
  logoSrc,
  animate = true
}: OutputModeOverlaysProps): React.JSX.Element {
  const logo = (
    <img
      src={logoSrc}
      alt="Logo"
      className="max-w-[70%] max-h-[60%] object-contain drop-shadow-[0_2px_12px_rgba(255,255,255,0.15)]"
      draggable={false}
    />
  )

  if (!animate) {
    return (
      <>
        {isBlackout ? <div className="absolute inset-0 z-20 bg-black" /> : null}
        {isLogoOnly && !isBlackout ? (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-black">
            {logo}
          </div>
        ) : null}
      </>
    )
  }

  return (
    <>
      <AnimatePresence>
        {isLogoOnly && !isBlackout ? (
          <motion.div
            key="logo-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3, ease: 'easeInOut' }}
            className="absolute inset-0 z-10 flex items-center justify-center bg-black"
          >
            {logo}
          </motion.div>
        ) : null}
      </AnimatePresence>
      <AnimatePresence>
        {isBlackout ? (
          <motion.div
            key="blackout-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeInOut' }}
            className="absolute inset-0 z-20 bg-black"
          />
        ) : null}
      </AnimatePresence>
    </>
  )
}
