import React from 'react'
import { Button } from './Button'

export interface ModalProps {
  isOpen: boolean
  onClose: () => void
  title: string
  children: React.ReactNode
  /** Custom footer. Pass `null` to hide the footer entirely. Omit for default Close. */
  footer?: React.ReactNode | null
  size?: 'sm' | 'md' | 'lg' | 'xl'
  align?: 'center' | 'top'
  /** Optional content between title and close (e.g. search). */
  headerExtra?: React.ReactNode
  /** Override body container classes (default includes padding + scroll). */
  bodyClassName?: string
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  children,
  footer,
  size = 'md',
  align = 'center',
  headerExtra,
  bodyClassName
}) => {
  if (!isOpen) return null

  const sizeClasses = {
    sm: 'max-w-sm',
    md: 'max-w-lg',
    lg: 'max-w-3xl',
    xl: 'max-w-5xl'
  }

  return (
    <div
      className={`fixed inset-0 z-50 flex justify-center p-md ${align === 'top' ? 'items-start pt-[10vh]' : 'items-center'}`}
    >
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/60 backdrop-blur-xs" onClick={onClose} />

      {/* Modal Content — white body with grey chrome header/footer */}
      <div
        className={`relative w-full bg-background-elevated border border-border-subtle rounded-xl shadow-xl z-10 flex flex-col max-h-[85vh] ${sizeClasses[size]}`}
      >
        {/* Header — lighter grey chrome */}
        <div className="flex items-center gap-md p-lg border-b border-border-subtle shrink-0 bg-background rounded-t-xl">
          <h2 className="text-lg font-bold text-text-primary shrink-0">{title}</h2>
          {headerExtra ? <div className="flex-1 min-w-0">{headerExtra}</div> : null}
          <button
            onClick={onClose}
            className="text-text-muted hover:text-text-primary text-xl font-semibold focus:outline-none shrink-0 ml-auto"
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        {/* Body — white elevated surface */}
        <div
          className={
            bodyClassName ??
            'p-lg overflow-y-auto text-sm text-text-secondary leading-relaxed bg-background-elevated'
          }
        >
          {children}
        </div>

        {/* Footer — grey chrome, matches header */}
        {footer === null ? null : footer !== undefined ? (
          <div className="flex items-center justify-between gap-sm p-lg border-t border-border-subtle bg-background rounded-b-xl w-full shrink-0">
            {footer}
          </div>
        ) : (
          <div className="flex justify-end gap-sm p-lg border-t border-border-subtle bg-background rounded-b-xl shrink-0">
            <Button onClick={onClose} variant="secondary" size="sm">
              Close
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}

// Dialog is a semantic alias of Modal
export const Dialog = Modal
