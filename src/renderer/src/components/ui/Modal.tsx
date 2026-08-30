import React from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { Dialog as DialogRoot, DialogPortal, DialogOverlay, DialogTitle } from './shadcn/dialog'
import { Button } from './Button'
import { cn } from '@/lib/utils'

export type ModalContentProps = Omit<
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>,
  'children'
> & {
  ref?: React.Ref<HTMLDivElement>
  'data-testid'?: string
  'data-capability-gate'?: string
  'data-kbd-scope'?: string
}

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
  /**
   * Props merged onto the dialog content root (header + body + footer).
   * Use for keyboard scopes so chrome (title / close) stays inside the same scope.
   */
  contentProps?: ModalContentProps
}

const sizeClasses = {
  sm: 'max-w-sm',
  md: 'max-w-lg',
  lg: 'max-w-3xl',
  xl: 'max-w-5xl'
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
  bodyClassName,
  contentProps
}) => {
  const {
    ref: contentRef,
    className: contentClassName,
    onOpenAutoFocus,
    ...restContentProps
  } = contentProps ?? {}

  return (
    <DialogRoot open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogPortal>
        <DialogOverlay className="bg-black/60 backdrop-blur-xs" />
        <DialogPrimitive.Content
          ref={contentRef}
          className={cn(
            'fixed left-[50%] z-50 flex w-full translate-x-[-50%] flex-col max-h-[85vh] border border-border-subtle bg-background-elevated shadow-xl duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 rounded-xl outline-none',
            sizeClasses[size],
            align === 'top' ? 'top-[10vh] translate-y-0' : 'top-[50%] translate-y-[-50%]',
            contentClassName
          )}
          onOpenAutoFocus={(event) => {
            if (onOpenAutoFocus) {
              onOpenAutoFocus(event)
              return
            }
            event.preventDefault()
          }}
          {...restContentProps}
        >
          <div className="flex items-center gap-md p-lg border-b border-border-subtle shrink-0 bg-background rounded-t-xl">
            <DialogTitle className="text-lg font-bold text-text-primary shrink-0">
              {title}
            </DialogTitle>
            {headerExtra ? <div className="flex-1 min-w-0">{headerExtra}</div> : null}
            <button
              type="button"
              onClick={onClose}
              className="text-text-muted hover:text-text-primary text-xl font-semibold focus:outline-none shrink-0 ml-auto"
              aria-label="Close"
            >
              &times;
            </button>
          </div>

          <div
            className={
              bodyClassName ??
              'p-lg overflow-y-auto text-sm text-text-secondary leading-relaxed bg-background-elevated'
            }
          >
            {children}
          </div>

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
        </DialogPrimitive.Content>
      </DialogPortal>
    </DialogRoot>
  )
}

// Dialog is a semantic alias of Modal
export const Dialog = Modal
