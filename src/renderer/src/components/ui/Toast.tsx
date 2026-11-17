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

export interface ToastItem {
  id: string
  message: string
  type?: ToastType
  duration?: number
  progress?: number
  isPersistent?: boolean
}

interface ToastContextType {
  toast: (message: string, type?: ToastType, duration?: number) => string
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
    (message: string, type: ToastType = 'info', duration = 3000) => {
      const id = Math.random().toString(36).substring(2, 9)
      const isPersistent = duration === 0
      const newToast: ToastItem = { id, message, type, duration, isPersistent }
      setToasts((prev) => [...prev, newToast])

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
              'pointer-events-auto rounded-r-md shadow-lg flex flex-col gap-xs',
              typeStyles[t.type || 'info']
            )}
          >
            <div className="flex items-center justify-between w-full gap-lg">
              <ToastTitle className="text-xs font-semibold text-text-primary">
                {t.message}
              </ToastTitle>
              <ToastClose className="static opacity-100 relative right-0 top-0" />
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
        <ToastViewport className="fixed bottom-14 sm:bottom-14 right-4 sm:right-4 top-auto left-auto flex flex-col gap-sm z-50 max-w-[calc(100vw-2rem)] sm:max-w-sm w-full p-0 pointer-events-none" />
      </RadixToastProvider>
    </ToastContext.Provider>
  )
}
