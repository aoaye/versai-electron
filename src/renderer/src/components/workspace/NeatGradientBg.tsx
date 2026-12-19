import React, { useEffect, useRef } from 'react'
import { NeatGradient } from '@firecms/neat'
import { gradientBackground, NEAT_CONFIGS, NeatConfigName } from './neatConfigs'

interface NeatGradientBgProps {
  name: NeatConfigName
  type?: 'preview' | 'live'
}

export const NeatGradientBg: React.FC<NeatGradientBgProps> = ({ name, type = 'preview' }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const fallbackRef = useRef<HTMLDivElement>(null)
  const config = NEAT_CONFIGS[name]

  useEffect(() => {
    const canvas = canvasRef.current
    const fallback = fallbackRef.current
    if (!canvas || !fallback) return

    // A projector normally has no keyboard focus. Only actual visibility matters.
    let gradient: NeatGradient | undefined
    let motion: Animation | undefined
    const showFallback = (): void => {
      canvas.hidden = true
      if (config.speed > 0 && !motion) {
        motion = fallback.animate(
          [{ transform: 'translate(-12%, -10%)' }, { transform: 'translate(12%, 10%)' }],
          {
            duration: 18000 / config.speed,
            direction: 'alternate',
            iterations: Infinity,
            easing: 'ease-in-out'
          }
        )
      }
    }

    canvas.addEventListener('webglcontextlost', showFallback)
    canvas.hidden = false
    try {
      gradient = new NeatGradient({
        ref: canvas,
        ...config,
        colors: config.colors.map((c) => ({ ...c })),
        resolution: type === 'preview' ? 0.3 : 0.5
      })
    } catch (error) {
      console.warn('Using CSS motion background because WebGL is unavailable', error)
      showFallback()
    }

    return () => {
      canvas.removeEventListener('webglcontextlost', showFallback)
      motion?.cancel()
      gradient?.destroy()
    }
  }, [config, type])

  return (
    <div
      data-motion-background={name}
      className="absolute inset-0 z-0 overflow-hidden pointer-events-none"
    >
      <div
        ref={fallbackRef}
        style={{ position: 'absolute', inset: '-20%', backgroundImage: gradientBackground(config) }}
      />
      <canvas key={`${name}-${type}`} ref={canvasRef} className="absolute inset-0 w-full h-full" />
    </div>
  )
}
