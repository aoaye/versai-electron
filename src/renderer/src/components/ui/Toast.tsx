/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react'
import {
  ToastProvider as RadixToastProvider,
  ToastViewport,
  Toast as RadixToast,
  ToastTitle,
  ToastClose
} from './shadcn/toast'
import { cn } from '@/lib/utils'

export type ToastType = 'success' | 'warning' | 'info' | 'danger'

export interface ToastOptions {
  replacementKey?: string
  duration?: number
  icon?: React.ReactNode
}

export interface ToastItem {
  replacementKey?: string
  id: string
  message: string
  type?: ToastType
  duration?: number
  progress?: number
  isPersistent?: boolean
  icon?: React.ReactNode
}

interface ToastContextType {
  toast: (message: string, type?: ToastType, durationOrOptions?: number | ToastOptions) => string
  updateToast: (id: string, updates: Partial<Omit<ToastItem, 'id'>>) => void
  dismissToast: (id: string) => void
}

const ToastContext = createContext<ToastContextType | undefined>(undefined)

export const useToast = (): ToastContextType => {
  const context = useContext(ToastContext)
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider')
  }
  return context
}

const typeStyles: Record<ToastType, string> = {
  success: 'bg-background-elevated border-action-success text-action-success border-l-4',
  warning: 'bg-background-elevated border-action-warning text-action-warning border-l-4',
  info: 'bg-background-elevated border-action-primary text-action-primary border-l-4',
  danger: 'bg-background-elevated border-action-danger text-action-danger border-l-4'
}

const MAX_VISIBLE = 3

interface Notice extends ToastItem {
  repetitions: number
  revision: number
}

// Mount only for visible notices. Progress changes leave the deadline alone.
function DismissTimer({ notice, remove }: { notice: Notice; remove: (id: string) => void }): null {
  const { id, revision, duration, isPersistent } = notice
  useEffect(() => {
    if (isPersistent) return
    const timer = window.setTimeout(() => remove(id), duration)
    return () => window.clearTimeout(timer)
  }, [id, revision, duration, isPersistent, remove])
  return null
}

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Callers need an ID synchronously, including two calls in the same React batch.
  const queue = useRef<Notice[]>([])
  const [visible, setVisible] = useState<Notice[]>([])
  const publish = useCallback((items: Notice[]) => {
    queue.current = items
    setVisible(items.slice(0, MAX_VISIBLE))
  }, [])

  const removeToast = useCallback(
    (id: string) => {
      publish(queue.current.filter((item) => item.id !== id))
    },
    [publish]
  )

  const toast = useCallback<ToastContextType['toast']>(
    (message, type = 'info', options = 3000) => {
      const {
        duration = 3000,
        replacementKey,
        icon
      } = typeof options === 'number' ? { duration: options } : options
      // Unkeyed persistent notifications are independent jobs, even when two
      // imports start with identical text. Each caller must own its progress ID.
      const existing = queue.current.find((item) =>
        replacementKey
          ? item.replacementKey === replacementKey
          : duration !== 0 &&
            !item.replacementKey &&
            !item.isPersistent &&
            item.message === message &&
            item.type === type
      )
      const notice: Notice = {
        id: existing?.id ?? crypto.randomUUID(),
        message,
        type,
        duration,
        replacementKey,
        icon,
        isPersistent: duration === 0,
        repetitions:
          existing?.message === message && existing.type === type ? existing.repetitions + 1 : 1,
        revision: (existing?.revision ?? 0) + 1
      }
      publish(
        existing
          ? queue.current.map((item) => (item === existing ? notice : item))
          : [...queue.current, notice]
      )
      return notice.id
    },
    [publish]
  )

  const updateToast = useCallback<ToastContextType['updateToast']>(
    (id, updates) => {
      publish(
        queue.current.map((item) => {
          if (item.id !== id) return item
          const next = { ...item, ...updates }
          if (updates.duration !== undefined) next.isPersistent = updates.duration === 0
          if (updates.duration !== undefined || next.isPersistent !== item.isPersistent)
            next.revision++
          if (next.message !== item.message || next.type !== item.type) next.repetitions = 1
          return next
        })
      )
    },
    [publish]
  )

  return (
    <ToastContext.Provider value={{ toast, updateToast, dismissToast: removeToast }}>
      <RadixToastProvider swipeDirection="right">
        {children}
        {visible.map((t) => (
          <RadixToast
            key={t.id}
            open
            duration={Infinity}
            onOpenChange={(open) => {
              if (!open) removeToast(t.id)
            }}
            className={cn(
              'pointer-events-none w-fit max-w-full p-xs pl-sm rounded-r-md shadow-lg flex flex-col gap-xs',
              typeStyles[t.type || 'info']
            )}
          >
            <DismissTimer notice={t} remove={removeToast} />
            <div className="flex items-center justify-between w-full gap-lg">
              <div className="flex items-center gap-xs min-w-0">
                {t.icon ? (
                  <span className="shrink-0 inline-flex items-center" data-testid="toast-icon">
                    {t.icon}
                  </span>
                ) : null}
                <ToastTitle className="text-xs font-semibold text-text-primary">
                  {t.message}
                </ToastTitle>
                {t.type === 'danger' && t.repetitions > 1 && (
                  <span className="shrink-0 text-xs font-semibold tabular-nums">
                    ×{t.repetitions}
                  </span>
                )}
              </div>
              <ToastClose
                aria-label="Dismiss notification"
                className="pointer-events-auto static opacity-100 relative right-0 top-0"
              />
            </div>
            {t.progress !== undefined && (
              <div className="w-full bg-border/20 h-1.5 rounded-full overflow-hidden mt-1 select-none">
                <div
                  className={cn(
                    'h-full transition-all duration-normal',
                    t.type === 'success'
                      ? 'bg-action-success'
                      : t.type === 'danger'
                        ? 'bg-action-danger'
                        : 'bg-action-primary'
                  )}
                  style={{ width: `${t.progress}%` }}
                />
              </div>
            )}
          </RadixToast>
        ))}
        <ToastViewport className="fixed bottom-14 sm:bottom-14 left-1/2 right-auto sm:right-auto -translate-x-1/2 top-auto flex flex-col items-center gap-xs z-50 w-max max-w-[min(42vw,24rem)] p-0 pointer-events-none" />
      </RadixToastProvider>
    </ToastContext.Provider>
  )
}
