/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useState, useCallback } from 'react'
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

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([])

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const toast = useCallback(
    (
      message: string,
      type: ToastType = 'info',
      durationOrOptions: number | ToastOptions = 3000
    ) => {
      const id = Math.random().toString(36).substring(2, 9)
      const duration =
        typeof durationOrOptions === 'number'
          ? durationOrOptions
          : (durationOrOptions.duration ?? 3000)
      const icon = typeof durationOrOptions === 'object' ? durationOrOptions.icon : undefined
      const isPersistent = duration === 0
      const replacementKey =
        typeof durationOrOptions === 'object' ? durationOrOptions.replacementKey : undefined
      const newToast: ToastItem = {
        id,
        message,
        type,
        duration,
        isPersistent,
        icon,
        replacementKey
      }
      setToasts((prev) => [
        ...(replacementKey ? prev.filter((item) => item.replacementKey !== replacementKey) : prev),
        newToast
      ])

      if (!isPersistent) {
        setTimeout(() => {
          removeToast(id)
        }, duration)
      }
      return id
    },
    [removeToast]
  )

  const updateToast = useCallback(
    (id: string, updates: Partial<Omit<ToastItem, 'id'>>) => {
      setToasts((prev) =>
        prev.map((t) => {
          if (t.id === id) {
            const merged = { ...t, ...updates }
            if (updates.duration !== undefined && updates.duration > 0 && t.isPersistent) {
              merged.isPersistent = false
              setTimeout(() => {
                removeToast(id)
              }, updates.duration)
            }
            return merged
          }
          return t
        })
      )
    },
    [removeToast]
  )

  const dismissToast = useCallback(
    (id: string) => {
      removeToast(id)
    },
    [removeToast]
  )

  return (
    <ToastContext.Provider value={{ toast, updateToast, dismissToast }}>
      <RadixToastProvider swipeDirection="right">
        {children}
        {toasts.map((t) => (
          <RadixToast
            key={t.id}
            open
            duration={t.isPersistent ? Infinity : t.duration}
            onOpenChange={(open) => {
              if (!open) removeToast(t.id)
            }}
            className={cn(
              'pointer-events-auto w-fit max-w-full p-xs pl-sm rounded-r-md shadow-lg flex flex-col gap-xs',
              typeStyles[t.type || 'info']
            )}
          >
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
              </div>
              <ToastClose
                aria-label="Dismiss notification"
                className="static opacity-100 relative right-0 top-0"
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
