import { operatorCommandBus } from '../../commands/operatorCommandBus'
import { useSettingsStore } from '../../stores/settingsStore'
import { useSpeakerPack } from '../../stores/speakerPackStore'
import { Button } from '../ui'

interface Props {
  hasRecording: boolean
  onOpenSettings?: () => void
  onDetect?: () => void
  busy?: boolean
  detecting?: boolean
  manual?: boolean
}

export function SpeakerDetectionPrompt({
  hasRecording,
  onOpenSettings,
  onDetect,
  busy,
  detecting,
  manual
}: Props): React.JSX.Element {
  const enabled = useSettingsStore((s) => s.speakerDetectionEnabled)
  const { status, label, downloading, error } = useSpeakerPack()
  const ready = enabled && status?.installed && !downloading
  function openSettings(): void {
    if (onOpenSettings) return onOpenSettings()
    void operatorCommandBus.dispatch({
      commandId: 'app.open_settings',
      source: 'ui',
      params: { row: 'speaker-detection' }
    })
  }
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-xs border-b border-border-subtle bg-background-secondary/40 px-sm py-xs text-xs text-text-secondary"
      data-testid="speaker-panel-empty-state"
    >
      <div role="status">
        <p className="font-medium text-text-primary">
          {detecting
            ? 'Detecting speakers…'
            : manual
              ? 'Only manual speaker labels are available.'
              : 'No speaker breakdown available'}
        </p>
        {!hasRecording && <p>Speaker detection requires a saved service recording.</p>}
        {!enabled && <p>Speaker detection is off.</p>}
        {!ready && (
          <p>
            {!status && error
              ? error
              : status && !status.installed
                ? 'Built-in speaker detection files are missing or damaged.'
                : `Speaker detection · ${label}`}
          </p>
        )}
        {ready && busy && !detecting && <p>Wait for recording processing to finish.</p>}
      </div>
      {ready && hasRecording && onDetect ? (
        <Button type="button" size="sm" disabled={busy || detecting} onClick={onDetect}>
          Detect speakers
        </Button>
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="speaker-empty-open-settings"
          onClick={openSettings}
        >
          Open Settings
        </Button>
      )}
    </div>
  )
}
