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
  const { status, error, refresh } = useSpeakerPack()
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
        a transcript. No voiceprints are saved. Built into VersAI — no download required.
      </p>
      <div className="flex flex-wrap items-center gap-xs">
        {status?.installed ? (
          <span role="status">Speaker detection · Built-in · Ready</span>
        ) : status && !status.installed ? (
          <span role="alert">
            Built-in speaker detection files are missing or damaged. Reinstall VersAI to restore
            them.
          </span>
        ) : !error ? (
          <span role="status">Speaker detection · Checking…</span>
        ) : null}
        {((!status && error) || (status && !status.installed)) && (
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
