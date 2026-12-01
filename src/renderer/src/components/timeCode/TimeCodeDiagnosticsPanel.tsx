import React from 'react'
import type {
  TimeCodeLockState,
  TimeCodeProviderDiagnostics,
  TimecodeComponents
} from '../../../../shared/timeCode'
import { useSettingsStore } from '../../stores/settingsStore'
import { useTimeCodeDiagnosticsStore } from '../../stores/timeCodeDiagnosticsStore'

/**
 * Read-only Time Code diagnostics panel (VRS-175).
 *
 * Renders LOCKED / FREEWHEEL / LOST / MISMATCHED / INVALID states plus decoded
 * external time versus internal service time. Never subscribes to slide or
 * media stores — this panel is a mirror of provider diagnostics only.
 */

const stateColor: Record<TimeCodeLockState, string> = {
  DISABLED: 'text-text-muted',
  DISCONNECTED: 'text-text-muted',
  SEEKING_LOCK: 'text-status-warning',
  LOCKED: 'text-status-success',
  FREEWHEEL: 'text-status-warning',
  LOST: 'text-status-danger',
  MISMATCHED: 'text-status-danger',
  INVALID: 'text-status-danger'
}

function pad(n: number, width: number = 2): string {
  return n.toString().padStart(width, '0')
}

function formatComponents(components: TimecodeComponents | null | undefined): string {
  if (!components) return '—'
  const separator = components.dropFrame ? ';' : ':'
  return `${pad(components.hours)}:${pad(components.minutes)}:${pad(components.seconds)}${separator}${pad(components.frames)}`
}

function formatMicroseconds(us: number | null | undefined): string {
  if (us == null) return '—'
  const totalMs = Math.floor(us / 1000)
  const hours = Math.floor(totalMs / 3_600_000)
  const minutes = Math.floor((totalMs % 3_600_000) / 60_000)
  const seconds = Math.floor((totalMs % 60_000) / 1000)
  const ms = totalMs % 1000
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}.${pad(ms, 3)}`
}

interface ProviderRowProps {
  diagnostics: TimeCodeProviderDiagnostics
  serviceUs: number | null
  defaultOpen?: boolean
}

const ProviderRow: React.FC<ProviderRowProps> = ({
  diagnostics,
  serviceUs,
  defaultOpen = true
}) => {
  const external = diagnostics.lastObservation?.components ?? null
  const offsetLabel = diagnostics.userOffsetUs
    ? `${diagnostics.userOffsetUs > 0 ? '+' : ''}${(diagnostics.userOffsetUs / 1000).toFixed(3)} ms`
    : '0 ms'
  const drift = diagnostics.driftPpm != null ? `${diagnostics.driftPpm.toFixed(1)} ppm` : '—'
  const quality =
    diagnostics.lastObservation?.quality != null
      ? diagnostics.lastObservation.quality.toFixed(2)
      : '—'
  return (
    <details
      className="border-border-subtle border-b py-1"
      data-testid={`time-code-diagnostics-${diagnostics.provider.toLowerCase()}`}
      open={defaultOpen}
    >
      <summary className="flex cursor-pointer items-center justify-between gap-2 py-1 font-semibold text-text-primary select-none">
        <span>{diagnostics.provider}</span>
        <span
          className={`text-[10px] uppercase tracking-wider ${stateColor[diagnostics.state]}`}
          data-testid={`time-code-diagnostics-${diagnostics.provider.toLowerCase()}-state`}
        >
          {diagnostics.state}
        </span>
      </summary>
      <div className="pb-2 pl-1 text-text-secondary">
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          <dt className="text-text-muted">External</dt>
          <dd
            className="font-mono text-text-primary"
            data-testid={`time-code-diagnostics-${diagnostics.provider.toLowerCase()}-external`}
          >
            {formatComponents(external)}
          </dd>
          <dt className="text-text-muted">Service</dt>
          <dd className="font-mono text-text-primary">{formatMicroseconds(serviceUs)}</dd>
          <dt className="text-text-muted">Rate</dt>
          <dd>
            {diagnostics.detectedFrameRateKey ?? '—'}
            {diagnostics.expectedFrameRateKey !== 'auto'
              ? ` (expected ${diagnostics.expectedFrameRateKey})`
              : ''}
          </dd>
          <dt className="text-text-muted">Drop-frame</dt>
          <dd>{external?.dropFrame ? 'yes' : 'no'}</dd>
          <dt className="text-text-muted">Offset</dt>
          <dd>{offsetLabel}</dd>
          <dt className="text-text-muted">Drift</dt>
          <dd>{drift}</dd>
          <dt className="text-text-muted">Quality</dt>
          <dd>{quality}</dd>
          <dt className="text-text-muted">Last frame</dt>
          <dd>{diagnostics.lastFrameAgeMs} ms ago</dd>
          <dt className="text-text-muted">Freewheel</dt>
          <dd>{diagnostics.freewheelMs} ms</dd>
          <dt className="text-text-muted">Frames since lock</dt>
          <dd>{diagnostics.framesSinceLock}</dd>
          <dt className="text-text-muted">Discontinuities</dt>
          <dd>{diagnostics.discontinuityCount}</dd>
          <dt className="text-text-muted">Malformed</dt>
          <dd>{diagnostics.malformedCount}</dd>
          <dt className="text-text-muted">Port / device</dt>
          <dd className="truncate">{diagnostics.sourceId ?? '—'}</dd>
        </dl>
        {diagnostics.lastErrorMessage ? (
          <p
            className="text-status-danger mt-2 text-[10px]"
            data-testid={`time-code-diagnostics-${diagnostics.provider.toLowerCase()}-error`}
          >
            {diagnostics.lastErrorCode ?? 'ERROR'}: {diagnostics.lastErrorMessage}
          </p>
        ) : null}
      </div>
    </details>
  )
}

export interface TimeCodeDiagnosticsPanelProps {
  embedded?: boolean
}

export const TimeCodeDiagnosticsPanel: React.FC<TimeCodeDiagnosticsPanelProps> = ({
  embedded = false
}) => {
  const enabled = useSettingsStore((s) => s.timeCodeDiagnosticsEnabled)
  const ltc = useTimeCodeDiagnosticsStore((s) => s.ltc)
  const mtc = useTimeCodeDiagnosticsStore((s) => s.mtc)
  const serviceClock = useTimeCodeDiagnosticsStore((s) => s.serviceClock)

  React.useEffect(() => {
    if (!enabled) return undefined
    const setter = useTimeCodeDiagnosticsStore.getState().setServiceClock
    let cancelled = false
    const tick = async (): Promise<void> => {
      try {
        const res = await window.api?.serviceClock?.getSnapshot?.()
        if (cancelled) return
        if (res?.success && res.data) setter(res.data)
      } catch {
        // ignore; the panel still shows the last known snapshot
      }
    }
    void tick()
    const id = window.setInterval(() => {
      void tick()
    }, 500)
    return (): void => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [enabled])

  if (!enabled) return null

  return (
    <aside
      className={
        embedded
          ? 'bg-background-elevated px-3 py-2 text-[11px] text-text-secondary'
          : 'border-border-subtle text-text-secondary max-h-[40%] min-h-0 shrink-0 overflow-auto border-t bg-background-elevated px-md py-sm text-[11px]'
      }
      aria-label="Time code diagnostics"
      data-testid="time-code-diagnostics-panel"
    >
      <div
        className={`mb-2 flex items-center gap-2 ${embedded ? 'justify-end' : 'justify-between'}`}
      >
        {!embedded ? (
          <span className="text-text-primary font-semibold text-[10px] uppercase tracking-wider">
            Time Code
          </span>
        ) : null}
        <span className="text-text-muted text-[10px]">
          Service {formatMicroseconds(serviceClock?.serviceUs ?? null)}
        </span>
      </div>
      <ProviderRow
        diagnostics={ltc}
        serviceUs={serviceClock?.serviceUs ?? null}
        defaultOpen={!embedded}
      />
      <ProviderRow
        diagnostics={mtc}
        serviceUs={serviceClock?.serviceUs ?? null}
        defaultOpen={!embedded}
      />
    </aside>
  )
}
