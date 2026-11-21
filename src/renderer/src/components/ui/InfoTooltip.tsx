import React, { useEffect, useId, useRef, useState } from 'react'
import { Info } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import { FLOATING_SURFACE_CLASSES } from './floatingSurface'

export interface InfoTooltipProps {
  content: React.ReactNode
  label?: string
  side?: 'top' | 'bottom' | 'left' | 'right'
  className?: string
}

const SIDE_CLASSES = {
  top: 'bottom-full left-1/2 -translate-x-1/2 mb-1.5',
  bottom: 'top-full left-1/2 -translate-x-1/2 mt-1.5',
  left: 'right-full top-1/2 -translate-y-1/2 mr-1.5',
  right: 'left-full top-1/2 -translate-y-1/2 ml-1.5'
} as const

/**
 * Accessible `(i)` info tooltip for progressive disclosure of technical explanations.
 * Opens on hover or keyboard focus, and dismisses on Escape or outside click.
 */
export const InfoTooltip: React.FC<InfoTooltipProps> = ({
  content,
  label = 'More information',
  side = 'top',
  className
}) => {
  const [open, setOpen] = useState(false)
  const tooltipId = useId()
  const containerRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    const onPointerDown = (e: MouseEvent): void => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('mousedown', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('mousedown', onPointerDown)
    }
  }, [open])

  return (
    <span
      ref={containerRef}
      className={cn('relative inline-flex items-center', className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label={label}
        aria-describedby={open ? tooltipId : undefined}
        onClick={() => setOpen((prev) => !prev)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full text-text-muted transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        <Info size={13} weight="bold" aria-hidden="true" />
      </button>
      {open ? (
        <span
          id={tooltipId}
          role="tooltip"
          className={cn(
            'pointer-events-none absolute z-50 w-56 px-2.5 py-1.5 text-2xs font-normal leading-snug',
            FLOATING_SURFACE_CLASSES,
            SIDE_CLASSES[side]
          )}
        >
          {content}
        </span>
      ) : null}
    </span>
  )
}
