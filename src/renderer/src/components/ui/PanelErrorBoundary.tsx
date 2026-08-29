/* eslint-disable react-refresh/only-export-components */
import React, { Component, type ErrorInfo, type ReactNode } from 'react'
import { ArrowsClockwise, Trash, FileText, Warning } from '@phosphor-icons/react'
import { useToast } from './Toast'
import { Button } from './Button'
import { logPanelError, openLogsFolder } from '../../diagnostics/log'

export type PanelErrorArea =
  | 'media'
  | 'displays'
  | 'database'
  | 'import'
  | 'service'
  | 'scripture'
  | 'editors'
  | 'transcription'

export interface PanelErrorBoundaryProps {
  area: PanelErrorArea
  children: ReactNode
  /** Optional recovery: remove the offending item / close editor. */
  onRemoveItem?: () => void
  /** Optional hook after the default structured log (VRS-065). */
  onError?: (error: Error, info: ErrorInfo, area: PanelErrorArea) => void
  /** Compact panel fallback (default) vs minimal output-window fallback. */
  variant?: 'panel' | 'output'
  /** When this value changes, clear a captured error (e.g. new output payload). */
  resetKey?: string | number
  className?: string
}

interface PanelErrorBoundaryState {
  error: Error | null
  /** Bumped on Retry so children remount cleanly. */
  resetKey: number
}

const AREA_LABELS: Record<PanelErrorArea, string> = {
  media: 'Media',
  displays: 'Displays',
  database: 'Library',
  import: 'Import',
  service: 'Service flow',
  scripture: 'Scripture',
  editors: 'Editor',
  transcription: 'Live transcript'
}

function PanelErrorFallback({
  area,
  error,
  onRetry,
  onRemoveItem
}: {
  area: PanelErrorArea
  error: Error
  onRetry: () => void
  onRemoveItem?: () => void
}): React.JSX.Element {
  const { toast } = useToast()
  const label = AREA_LABELS[area]

  return (
    <div
      className="h-full w-full min-h-[120px] flex flex-col items-center justify-center gap-sm p-md bg-background-secondary/40 border border-border-subtle rounded-md text-center select-none"
      role="alert"
      data-testid="panel-error-fallback"
      data-area={area}
    >
      <Warning size={22} weight="fill" className="text-status-warning" />
      <div className="flex flex-col gap-3xs max-w-[280px]">
        <span className="text-xs font-bold text-text-primary">{label} panel error</span>
        <span className="text-[10px] text-text-secondary leading-relaxed">
          Something went wrong in this panel. Other panels and live output keep running. You can
          retry, or remove the current item if it is the cause.
        </span>
        {error.message ? (
          <span className="text-[9px] font-mono text-text-muted truncate" title={error.message}>
            {error.message}
          </span>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-xs pt-2xs">
        <Button
          type="button"
          variant="primary"
          size="sm"
          leftIcon={<ArrowsClockwise size={12} weight="bold" />}
          onClick={onRetry}
          data-testid="panel-error-retry"
        >
          Retry
        </Button>
        {onRemoveItem ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            leftIcon={<Trash size={12} weight="bold" />}
            onClick={() => {
              onRemoveItem()
              onRetry()
            }}
            data-testid="panel-error-remove"
          >
            Remove item
          </Button>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          leftIcon={<FileText size={12} weight="bold" />}
          onClick={() => {
            void openLogsFolder().then((ok) => {
              if (!ok) {
                toast('Could not open logs folder', 'danger', 3500)
              }
            })
          }}
          data-testid="panel-error-open-logs"
        >
          Open logs
        </Button>
      </div>
    </div>
  )
}

function OutputErrorFallback({ onRetry }: { onRetry: () => void }): React.JSX.Element {
  return (
    <div
      className="w-screen h-screen bg-black flex flex-col items-center justify-center gap-sm select-none"
      role="alert"
      data-testid="output-error-fallback"
    >
      <span className="text-white/40 font-sans text-sm tracking-wide">
        Output error - waiting for next update
      </span>
      <button
        type="button"
        onClick={onRetry}
        className="text-[11px] font-semibold text-white/50 hover:text-white/80 bg-transparent border border-white/20 rounded px-sm py-2xs cursor-pointer"
        data-testid="panel-error-retry"
      >
        Retry
      </button>
    </div>
  )
}

/**
 * Isolates React render failures to a single workspace / output region so siblings
 * and live sync keep running.
 */
export class PanelErrorBoundary extends Component<
  PanelErrorBoundaryProps,
  PanelErrorBoundaryState
> {
  state: PanelErrorBoundaryState = { error: null, resetKey: 0 }

  static getDerivedStateFromError(error: Error): Partial<PanelErrorBoundaryState> {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    const { area, onError } = this.props
    console.error(`[PanelErrorBoundary:${area}]`, error, info.componentStack)
    if (onError) {
      onError(error, info, area)
    } else {
      logPanelError(error, info, area)
    }
  }

  componentDidUpdate(prevProps: PanelErrorBoundaryProps): void {
    if (
      this.state.error &&
      prevProps.resetKey !== this.props.resetKey &&
      this.props.resetKey !== undefined
    ) {
      this.setState((prev) => ({ error: null, resetKey: prev.resetKey + 1 }))
    }
  }

  private handleRetry = (): void => {
    this.setState((prev) => ({ error: null, resetKey: prev.resetKey + 1 }))
  }

  render(): ReactNode {
    const { children, area, onRemoveItem, variant = 'panel', className } = this.props
    const { error, resetKey } = this.state

    if (error) {
      if (variant === 'output') {
        return <OutputErrorFallback onRetry={this.handleRetry} />
      }
      return (
        <div className={className ?? 'h-full w-full min-h-0'}>
          <PanelErrorFallback
            area={area}
            error={error}
            onRetry={this.handleRetry}
            onRemoveItem={onRemoveItem}
          />
        </div>
      )
    }

    return <React.Fragment key={resetKey}>{children}</React.Fragment>
  }
}
