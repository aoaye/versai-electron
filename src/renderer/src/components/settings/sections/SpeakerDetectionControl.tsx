import { useState } from 'react'
import { useSettingsStore } from '../../../stores/settingsStore'
import { useSpeakerPack } from '../../../stores/speakerPackStore'
import { Button } from '../../ui'
import { SettingsToggleRow } from './SettingsSectionChrome'

export function SpeakerDetectionControl(): React.JSX.Element {
  const enabled = useSettingsStore((s) => s.speakerDetectionEnabled)
  const updateSettings = useSettingsStore((s) => s.updateSettings)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const { status, label, downloading, error, refresh, install } = useSpeakerPack()
  async function toggle(checked: boolean): Promise<void> {
    setSaving(true)
    setSaveError(false)
    try {
      await updateSettings({ speakerDetectionEnabled: checked })
    } catch {
      setSaveError(true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-xs text-xs text-text-secondary">
      <SettingsToggleRow
        id="speaker-detection"
        visible
        htmlFor="speaker-detection-toggle"
        label="Speaker detection"
        checked={enabled}
        disabled={saving}
        onCheckedChange={(checked) => void toggle(checked)}
      />
      <p>
        Group speakers anonymously on this computer when a service recording is saved, even without
        a transcript. No voiceprints are saved. Requires the optional speaker pack.
      </p>
      {enabled && status && !status.installed && !downloading && (
        <p>Download the speaker pack to start detecting speakers.</p>
      )}
      <div className="flex flex-wrap items-center gap-xs">
        {status || !error ? <span role="status">Speaker pack · {label}</span> : null}
        {status && !status.installed && !downloading && (
          <Button type="button" size="sm" onClick={() => void install()}>
            {error ? 'Retry download' : 'Download speaker pack'} ({Math.ceil(status.bytes / 1e6)}{' '}
            MB)
          </Button>
        )}
        {!status && error && (
          <Button type="button" size="sm" onClick={() => void refresh()}>
            Retry check
          </Button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {saveError && <p role="alert">Could not save your choice. Try again.</p>}
    </div>
  )
}
