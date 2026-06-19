import React, { useEffect, useRef } from 'react'
import { NeatGradient } from '@firecms/neat'

interface NeatGradientBgProps {
  config: Omit<ConstructorParameters<typeof NeatGradient>[0], 'ref'>
}

export const NeatGradientBg: React.FC<NeatGradientBgProps> = ({ config }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const gradientRef = useRef<NeatGradient | null>(null)

  useEffect(() => {
    if (!canvasRef.current) return

    // Instantiate NeatGradient directly passing the canvas element reference
    const gradient = new NeatGradient({
      ref: canvasRef.current,
      ...config
    })
    gradientRef.current = gradient

    return () => {
      if (gradientRef.current) {
        try {
          gradientRef.current.destroy()
        } catch (e) {
          console.error('Failed to destroy NeatGradient context:', e)
        }
      }
    }
  }, [config])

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
