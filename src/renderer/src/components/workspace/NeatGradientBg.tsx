import React, { useEffect, useRef } from 'react'
import { NeatGradient } from '@firecms/neat'
import { useSettingsStore } from '../../stores'
import { NEAT_CONFIGS, NeatConfigName } from './neatConfigs'

interface NeatGradientBgProps {
  name: NeatConfigName
  type?: 'preview' | 'live'
}

interface OptimizedNeatGradient {
  _isVisible: boolean
  _visibilityHandler?: () => void
}

/**
 * One WebGL Neat instance per mount. Depend on `name` (stable string) rather than
 * a config object identity so React Strict Mode / parent re-renders do not thrash contexts.
 */
export const NeatGradientBg: React.FC<NeatGradientBgProps> = ({ name, type = 'preview' }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const gradientRef = useRef<NeatGradient | null>(null)
  const { performanceMode } = useSettingsStore()

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const config = NEAT_CONFIGS[name]
    let cancelled = false

    const resolutionScale = (() => {
      if (type === 'preview') {
        if (performanceMode === 'high' || performanceMode === 'ultra') return 0.5
        if (performanceMode === 'basic') return 0.2
        return 0.3
      }
      if (performanceMode === 'high' || performanceMode === 'ultra') return 0.8
      if (performanceMode === 'basic') return 0.3
      return 0.5
    })()

    let gradient: NeatGradient
    try {
      // Spread into a mutable plain object — Neat mutates color entries at runtime
      gradient = new NeatGradient({
        ref: canvas,
        ...config,
        colors: config.colors.map((c) => ({ ...c })),
        resolution: resolutionScale
      })
    } catch (e) {
      console.error('Failed to create NeatGradient context:', e)
      return
    }

    if (cancelled) {
      try {
        gradient.destroy()
      } catch {
        /* ignore */
      }
      return
    }

    gradientRef.current = gradient

    const getOptGradient = (): OptimizedNeatGradient | null => {
      return gradientRef.current as unknown as OptimizedNeatGradient | null
    }

    const handleWindowBlur = (): void => {
      const opt = getOptGradient()
      if (opt) opt._isVisible = false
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

    const speed = Number(config.speed ?? 4)
    let staticPauseTimeout: ReturnType<typeof setTimeout> | null = null

    const pauseStaticLoop = (): void => {
      const opt = getOptGradient()
      if (speed === 0 && opt) {
        staticPauseTimeout = setTimeout(() => {
          const innerOpt = getOptGradient()
          if (innerOpt) innerOpt._isVisible = false
        }, 200)
      }
    }

    pauseStaticLoop()

    const handleResize = (): void => {
      const opt = getOptGradient()
      if (speed === 0 && opt) {
        if (staticPauseTimeout) clearTimeout(staticPauseTimeout)
        opt._isVisible = true
        opt._visibilityHandler?.()
        pauseStaticLoop()
      }
    }

    window.addEventListener('resize', handleResize)

    return () => {
      cancelled = true
      window.removeEventListener('blur', handleWindowBlur)
      window.removeEventListener('focus', handleWindowFocus)
      window.removeEventListener('resize', handleResize)
      if (staticPauseTimeout) clearTimeout(staticPauseTimeout)

      const instance = gradientRef.current
      gradientRef.current = null
      if (instance) {
        try {
          instance.destroy()
        } catch (e) {
          console.error('Failed to destroy NeatGradient context:', e)
        }
      }
    }
  }, [name, performanceMode, type])

  return (
    <canvas
      key={`${name}-${type}`}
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
