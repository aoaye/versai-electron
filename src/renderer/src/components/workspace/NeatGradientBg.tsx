import React, { useEffect, useRef } from 'react'
import { NeatGradient } from '@firecms/neat'
import { useSettingsStore } from '../../stores'

interface NeatGradientBgProps {
  config: Omit<ConstructorParameters<typeof NeatGradient>[0], 'ref'>
  type?: 'preview' | 'live'
}

interface OptimizedNeatGradient extends NeatGradient {
  _isVisible: boolean
  _visibilityHandler?: () => void
}

export const NeatGradientBg: React.FC<NeatGradientBgProps> = ({ config, type = 'preview' }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const gradientRef = useRef<NeatGradient | null>(null)
  const { performanceMode } = useSettingsStore()

  useEffect(() => {
    if (!canvasRef.current) return

    // Determine target resolution based on performance mode and display type
    const resolutionScale = (() => {
      if (type === 'preview') {
        if (performanceMode === 'quality') return 0.5
        if (performanceMode === 'low-power') return 0.2
        return 0.3 // balanced
      } else {
        if (performanceMode === 'quality') return 0.8
        if (performanceMode === 'low-power') return 0.3
        return 0.5 // balanced
      }
    })()

    // Instantiate NeatGradient directly passing the canvas element reference
    const gradient = new NeatGradient({
      ref: canvasRef.current,
      ...config,
      resolution: resolutionScale
    })
    gradientRef.current = gradient

    const getOptGradient = (): OptimizedNeatGradient | null => {
      return gradientRef.current as unknown as OptimizedNeatGradient | null
    }

    // Window focus/blur optimizations
    const handleWindowBlur = (): void => {
      const opt = getOptGradient()
      if (opt) {
        opt._isVisible = false
      }
    }

    const handleWindowFocus = (): void => {
      const opt = getOptGradient()
      if (opt) {
        opt._isVisible = true
        opt._visibilityHandler?.()
      }
    }

    window.addEventListener('blur', handleWindowBlur)
    window.addEventListener('focus', handleWindowFocus)

    // Static background smart pausing (speed = 0)
    const speed = config.speed !== undefined ? config.speed : 4
    let staticPauseTimeout: NodeJS.Timeout | null = null

    const pauseStaticLoop = (): void => {
      const opt = getOptGradient()
      if (speed === 0 && opt) {
        staticPauseTimeout = setTimeout(() => {
          const innerOpt = getOptGradient()
          if (innerOpt) {
            innerOpt._isVisible = false
          }
        }, 200) // 200ms buffer to compile shader and render first frame
      }
    }

    pauseStaticLoop()

    // Redraw static frame on window resize
    const handleResize = (): void => {
      const opt = getOptGradient()
      if (speed === 0 && opt) {
        if (staticPauseTimeout) clearTimeout(staticPauseTimeout)

        // Wake up loop to redraw new dimensions
        opt._isVisible = true
        opt._visibilityHandler?.()

        // Re-pause after dimensions settle
        pauseStaticLoop()
      }
    }

    window.addEventListener('resize', handleResize)

    return () => {
      window.removeEventListener('blur', handleWindowBlur)
      window.removeEventListener('focus', handleWindowFocus)
      window.removeEventListener('resize', handleResize)
      if (staticPauseTimeout) clearTimeout(staticPauseTimeout)

      if (gradientRef.current) {
        try {
          gradientRef.current.destroy()
        } catch (e) {
          console.error('Failed to destroy NeatGradient context:', e)
        }
      }
    }
  }, [config, performanceMode, type])

  return (
    <canvas
      ref={canvasRef}
      style={{
        width: '100%',
        height: '100%',
        position: 'absolute',
        inset: 0,
        zIndex: 0,
        pointerEvents: 'none'
      }}
    />
  )
}
