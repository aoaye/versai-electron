/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useState, useCallback } from 'react'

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

  const typeStyles = {
    success: 'bg-background-elevated border-action-success text-action-success',
    warning: 'bg-background-elevated border-action-warning text-action-warning',
    info: 'bg-background-elevated border-action-primary text-action-primary',
    danger: 'bg-background-elevated border-action-danger text-action-danger'
  }

  return (
    <ToastContext.Provider value={{ toast, updateToast, dismissToast }}>
      {children}
      {/* Toast Render Portal */}
      <div className="fixed bottom-[60px] right-lg flex flex-col gap-sm z-50 pointer-events-none max-w-sm w-full">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto p-md border-l-4 rounded-r-md shadow-lg flex flex-col gap-xs transition-all duration-normal ${
              typeStyles[t.type || 'info']
            }`}
          >
            <div className="flex items-center justify-between w-full">
              <span className="text-xs font-semibold text-text-primary">{t.message}</span>
              <button
                onClick={() => removeToast(t.id)}
                className="text-text-muted hover:text-text-primary ml-lg focus:outline-none bg-transparent border-0 cursor-pointer text-sm"
              >
                &times;
              </button>
            </div>
            {t.progress !== undefined && (
              <div className="w-full bg-border/20 h-1.5 rounded-full overflow-hidden mt-1 select-none">
                <div
                  className={`h-full transition-all duration-normal ${
                    t.type === 'success'
                      ? 'bg-action-success'
                      : t.type === 'danger'
                        ? 'bg-action-danger'
                        : 'bg-action-primary'
                  }`}
                  style={{ width: `${t.progress}%` }}
                />
              </div>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
