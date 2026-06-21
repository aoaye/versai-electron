import React from 'react'
import { Button } from './Button'

export interface ModalProps {
  isOpen: boolean
  onClose: () => void
  title: string
  children: React.ReactNode
  footer?: React.ReactNode
  size?: 'sm' | 'md' | 'lg' | 'xl'
  align?: 'center' | 'top'
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  children,
  footer,
  size = 'md',
  align = 'center'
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

      {/* Modal Content */}
      <div
        className={`relative w-full bg-background-elevated border border-border-subtle rounded-xl shadow-xl z-10 flex flex-col max-h-[85vh] ${sizeClasses[size]}`}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-lg border-b border-border-subtle">
          <h2 className="text-lg font-bold text-text-primary">{title}</h2>
          <button
            onClick={onClose}
            className="text-text-muted hover:text-text-primary text-xl font-semibold focus:outline-none"
          >
            &times;
          </button>
        </div>

        {/* Body */}
        <div className="p-lg overflow-y-auto text-sm text-text-secondary leading-relaxed">
          {children}
        </div>

        {/* Footer */}
        {footer ? (
          <div className="flex items-center justify-between gap-sm p-lg border-t border-border-subtle bg-background-secondary/50 rounded-b-xl w-full">
            {footer}
          </div>
        ) : (
          <div className="flex justify-end gap-sm p-lg border-t border-border-subtle bg-background-secondary/50 rounded-b-xl">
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
