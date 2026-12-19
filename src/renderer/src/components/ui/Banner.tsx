import React from 'react'
import { CheckCircle, Info, Warning, WarningOctagon, X } from '@phosphor-icons/react'
import { Button } from './Button'
import { cn } from '@/lib/utils'

export type BannerVariant = 'info' | 'warning' | 'danger' | 'success'

export interface BannerProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  variant?: BannerVariant
  title?: string
  children: React.ReactNode
  icon?: React.ReactNode
  action?: React.ReactNode
  onDismiss?: () => void
  dismissLabel?: string
}

const VARIANT_CLASSES: Record<BannerVariant, string> = {
  info: 'bg-banner-info-bg border-banner-info-border text-banner-info-fg',
  warning: 'bg-banner-warning-bg border-banner-warning-border text-banner-warning-fg',
  danger: 'bg-banner-danger-bg border-banner-danger-border text-banner-danger-fg',
  success: 'bg-banner-success-bg border-banner-success-border text-banner-success-fg'
}

const DEFAULT_ICONS: Record<BannerVariant, React.ReactNode> = {
  info: <Info size={14} weight="bold" aria-hidden="true" />,
  warning: <Warning size={14} weight="bold" aria-hidden="true" />,
  danger: <WarningOctagon size={14} weight="bold" aria-hidden="true" />,
  success: <CheckCircle size={14} weight="bold" aria-hidden="true" />
}

/**
 * Standardized accessible notice/warning banner with WCAG AA light & dark contrast tokens.
 */
export const Banner: React.FC<BannerProps> = ({
  variant = 'info',
  title,
  children,
  icon,
  action,
  onDismiss,
  dismissLabel = 'Dismiss',
  className,
  ...props
}) => {
  return (
    <div
      role="status"
      className={cn(
        'flex flex-wrap items-center justify-between gap-sm border-b px-md py-xs text-xs font-sans',
        VARIANT_CLASSES[variant],
        className
      )}
      {...props}
    >
      <div className="flex min-w-0 flex-[1_1_12rem] items-center gap-xs [overflow-wrap:anywhere]">
        <span className="shrink-0">{icon ?? DEFAULT_ICONS[variant]}</span>
        {title ? <span className="min-w-0 font-semibold">{title}</span> : null}
        <div className="min-w-0">{children}</div>
      </div>
      {(action || onDismiss) && (
        <div className="flex max-w-full flex-wrap items-center gap-xs">
          {action}
          {onDismiss && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={onDismiss}
              aria-label={dismissLabel}
              className="h-6 w-6 p-0 text-current opacity-80 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
            >
              <X size={12} weight="bold" />
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
