import React, { useState } from 'react'
import { useSettingsStore } from '../../stores/settingsStore'
import { TimeCodeDiagnosticsPanel } from '../timeCode/TimeCodeDiagnosticsPanel'
import { LiveDiagnosticsPanel } from '../suggestions/LiveDiagnosticsPanel'
import { Button } from '../ui'
import { LyricTrackingDiagnosticsPanel } from './LyricTrackingDiagnosticsPanel'

type DiagnosticSectionId = 'live' | 'lyric' | 'timecode'

interface DiagnosticSectionConfig {
  id: DiagnosticSectionId
  title: string
  statusLabel: string
}

interface DisabledDiagnosticNoticeProps {
  message: string
  testId: string
  onEnable: () => void
}

const DisabledDiagnosticNotice: React.FC<DisabledDiagnosticNoticeProps> = ({
  message,
  testId,
  onEnable
}) => (
  <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-text-secondary">
    <span>{message}</span>
    <Button type="button" variant="secondary" size="xs" data-testid={testId} onClick={onEnable}>
      Enable
    </Button>
  </div>
)

/**
 * Attachable Dockview workspace panel consolidating Live Audio & Suggestions,
 * Lyric Tracking, and Timecode diagnostics under independent collapsible sections.
 */
export const DiagnosticsWorkspacePanel: React.FC = () => {
  const liveEnabled = useSettingsStore((s) => s.liveSuggestionDiagnosticsEnabled === true)
  const audioCaptureEnabled = useSettingsStore((s) => s.audioCaptureEnabled === true)
  const lyricEnabled = useSettingsStore((s) => s.lyricTrackingDiagnosticsEnabled === true)
  const timecodeEnabled = useSettingsStore((s) => s.timeCodeDiagnosticsEnabled === true)
  const updateSettings = useSettingsStore((s) => s.updateSettings)

  const [openSections, setOpenSections] = useState<Record<DiagnosticSectionId, boolean>>({
    live: false,
    lyric: false,
    timecode: false
  })

  const toggleSection = (id: DiagnosticSectionId): void => {
    setOpenSections((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const sections: readonly DiagnosticSectionConfig[] = [
    {
      id: 'live',
      title: 'Live Audio & Suggestions',
      statusLabel: liveEnabled ? (audioCaptureEnabled ? 'Active' : 'Standby') : 'Off'
    },
    {
      id: 'lyric',
      title: 'Lyric Tracking',
      statusLabel: lyricEnabled ? 'Active' : 'Off'
    },
    {
      id: 'timecode',
      title: 'Timecode',
      statusLabel: timecodeEnabled ? 'Active' : 'Off'
    }
  ]

  const renderSectionBody = (id: DiagnosticSectionId): React.ReactNode => {
    if (id === 'live') {
      if (!liveEnabled) {
        return (
          <DisabledDiagnosticNotice
            message="Live audio and suggestion diagnostics are turned off."
            testId="diagnostics-enable-live"
            onEnable={() => void updateSettings({ liveSuggestionDiagnosticsEnabled: true })}
          />
        )
      }
      if (!audioCaptureEnabled) {
        return (
          <p className="px-3 py-2 text-xs text-text-secondary">
            Live diagnostics are enabled. Start live audio capture to stream telemetry.
          </p>
        )
      }
      return <LiveDiagnosticsPanel embedded />
    }

    if (id === 'lyric') {
      if (!lyricEnabled) {
        return (
          <DisabledDiagnosticNotice
            message="Lyric tracking diagnostics are turned off."
            testId="diagnostics-enable-lyric"
            onEnable={() => void updateSettings({ lyricTrackingDiagnosticsEnabled: true })}
          />
        )
      }
      return <LyricTrackingDiagnosticsPanel embedded />
    }

    if (!timecodeEnabled) {
      return (
        <DisabledDiagnosticNotice
          message="Timecode diagnostics are turned off."
          testId="diagnostics-enable-timecode"
          onEnable={() => void updateSettings({ timeCodeDiagnosticsEnabled: true })}
        />
      )
    }
    return <TimeCodeDiagnosticsPanel embedded />
  }

  return (
    <section
      data-testid="diagnostics-workspace-panel"
      aria-label="Diagnostics"
      className="flex h-full min-h-0 flex-col gap-2 overflow-y-auto bg-background-elevated p-3 text-xs text-text-primary"
    >
      <div className="flex shrink-0 items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
          Diagnostics
        </span>
        <span className="text-[11px] text-text-muted">Expand a section to inspect telemetry</span>
      </div>

      {sections.map((section) => {
        const isOpen = openSections[section.id]
        return (
          <div
            key={section.id}
            data-testid={`diagnostics-section-${section.id}`}
            className="shrink-0 overflow-hidden rounded-md border border-border-subtle bg-background-primary/40"
          >
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={isOpen}
              data-testid={`diagnostics-section-toggle-${section.id}`}
              className="h-auto w-full justify-between rounded-none px-3 py-2 text-left text-xs font-semibold text-text-primary hover:bg-background-elevated"
              onClick={() => toggleSection(section.id)}
            >
              <span>{section.title}</span>
              <span className="flex items-center gap-2 text-[11px] font-normal text-text-muted">
                <span>{section.statusLabel}</span>
                <span>{isOpen ? 'Minimize' : 'Expand'}</span>
              </span>
            </Button>
            {isOpen ? <div className="min-h-0">{renderSectionBody(section.id)}</div> : null}
          </div>
        )
      })}
    </section>
  )
}
