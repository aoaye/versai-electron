import React from 'react'
import { Button, Modal, Switch } from '../ui'
import { useSettingsStore } from '../../stores'
import { useServiceRecordingStore } from '../../stores/serviceRecordingStore'

/**
 * Preflight disclosure before starting a local service recording (VRS-141).
 * Shows the standing default/policy and allows a per-run override without mutating settings.
 */
export const RecordingPreflightDialog: React.FC = () => {
  const preflightOpen = useServiceRecordingStore((s) => s.preflightOpen)
  const closePreflight = useServiceRecordingStore((s) => s.closePreflight)
  const startRecording = useServiceRecordingStore((s) => s.startRecording)
  const lastError = useServiceRecordingStore((s) => s.lastError)
  const recordingEnabledDefault = useSettingsStore((s) => s.recordingEnabledDefault)
  /** null = follow policy default for this open; boolean = operator override for this run only. */
  const [runOverride, setRunOverride] = React.useState<boolean | null>(null)
  const [busy, setBusy] = React.useState(false)

  const recordThisRun = runOverride ?? recordingEnabledDefault === true

  const policyLabel =
    recordingEnabledDefault === true
      ? 'Your local preference is to record services by default.'
      : 'Your local preference is not to record by default.'

  const handleClose = (): void => {
    if (busy) return
    setRunOverride(null)
    setBusy(false)
    closePreflight()
  }

  return (
    <Modal
      isOpen={preflightOpen}
      onClose={handleClose}
      title="Service recording"
      size="sm"
      footer={
        <>
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={handleClose}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={busy}
            data-testid="recording-preflight-confirm"
            onClick={() => {
              setBusy(true)
              void startRecording(recordThisRun).finally(() => {
                setBusy(false)
                setRunOverride(null)
              })
            }}
          >
            {recordThisRun ? 'Start recording' : 'Continue without recording'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-md text-sm text-text-secondary">
        <p>
          Recordings stay on this computer under the app data folder. They preserve every channel
          from the selected input device and are never uploaded automatically.
        </p>
        <p
          className="text-xs font-semibold text-text-primary"
          data-testid="recording-policy-disclosure"
        >
          {policyLabel}
        </p>
        <p className="text-[11px] text-text-muted">
          Changing the switch below only affects this run. It does not update your saved default.
        </p>
        <div className="flex items-center justify-between gap-sm rounded-md border border-border-subtle px-sm py-xs">
          <span className="text-xs font-semibold text-text-secondary">Record this service</span>
          <Switch
            checked={recordThisRun}
            onCheckedChange={(checked) => setRunOverride(checked)}
            aria-label="Record this service"
            data-testid="recording-preflight-override"
          />
        </div>
        {lastError ? (
          <p
            className="text-xs text-action-danger"
            role="alert"
            data-testid="recording-preflight-error"
          >
            {lastError}
          </p>
        ) : null}
      </div>
    </Modal>
  )
}
