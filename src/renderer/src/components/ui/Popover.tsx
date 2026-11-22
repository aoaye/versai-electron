import React, { useEffect, useRef } from 'react'
import { cn } from '@/lib/utils'
import { FLOATING_SURFACE_CLASSES } from './floatingSurface'

export interface PopoverProps {
  isOpen: boolean
  onClose: () => void
  trigger: React.ReactNode
  children: React.ReactNode
  align?: 'left' | 'right'
  className?: string
  contentClassName?: string
  'aria-label'?: string
}

/**
 * Shared accessible popover surface with outside-click and Escape dismissal.
 */
export const Popover: React.FC<PopoverProps> = ({
  isOpen,
  onClose,
  trigger,
  children,
  align = 'right',
  className,
  contentClassName,
  'aria-label': ariaLabel
}) => {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isOpen) return
    const handlePointerDown = (event: MouseEvent): void => {
      const target = event.target as Node | null
      if (
        target instanceof Element &&
        target.closest('[data-radix-popper-content-wrapper], [role="listbox"]')
      ) {
        return
      }
      if (containerRef.current && target && !containerRef.current.contains(target)) {
        onClose()
      }
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        if (
          event.defaultPrevented ||
          document.querySelector('[data-radix-popper-content-wrapper] [role="listbox"]')
        ) {
          return
        }
        onClose()
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, onClose])

  return (
    <div ref={containerRef} className={cn('relative inline-block', className)}>
      {trigger}
      {isOpen ? (
        <div
          role="dialog"
          aria-label={ariaLabel}
          className={cn(
            'absolute top-full mt-xs z-50 p-sm',
            FLOATING_SURFACE_CLASSES,
            align === 'right' ? 'right-0' : 'left-0',
            contentClassName
          )}
        >
          {children}
        </div>
      ) : null}
    </div>
  )
}
