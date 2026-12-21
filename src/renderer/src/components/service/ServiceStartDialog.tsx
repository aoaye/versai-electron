import React from 'react'
import { Button, Checkbox, Input, Modal, Switch } from '../ui'
import { useSettingsStore } from '../../stores'
import { useProductionPreflightStore } from '../../stores/productionPreflightStore'
import { useServiceEventStore } from '../../stores/serviceEventStore'
import { useServiceStartPromptStore } from '../../stores/serviceStartPromptStore'

/**
 * Unified Service Start / Auto-Start & Recording Consent dialog (UI-20).
 * Replaces the separate standalone Recording pop-up and combines preflight shortcut,
 * "Also record audio" toggle, recording consent/destination disclosure, and
 * persisted "Don't ask again" preference.
 */
export const ServiceStartDialog: React.FC = () => {
  const open = useServiceStartPromptStore((s) => s.open)
  const trigger = useServiceStartPromptStore((s) => s.trigger)
  const pendingTitle = useServiceStartPromptStore((s) => s.pendingTitle)
  const pendingPlanId = useServiceStartPromptStore((s) => s.pendingPlanId)
  const setPendingTitle = useServiceStartPromptStore((s) => s.setPendingTitle)
  const recordAudio = useServiceStartPromptStore((s) => s.recordAudio)
  const saveTranscript = useServiceStartPromptStore((s) => s.saveTranscript)
  const dontAskAgain = useServiceStartPromptStore((s) => s.dontAskAgain)
  const busy = useServiceStartPromptStore((s) => s.busy)
  const error = useServiceStartPromptStore((s) => s.error)
  const setRecordAudio = useServiceStartPromptStore((s) => s.setRecordAudio)
  const setSaveTranscript = useServiceStartPromptStore((s) => s.setSaveTranscript)
  const setDontAskAgain = useServiceStartPromptStore((s) => s.setDontAskAgain)
  const close = useServiceStartPromptStore((s) => s.close)
  const confirm = useServiceStartPromptStore((s) => s.confirm)

  const recordingEnabledDefault = useSettingsStore((s) => s.recordingEnabledDefault)
  const openRunStatus = useServiceEventStore((s) => s.openRun?.status ?? null)
  const isAlreadyActive = openRunStatus === 'ACTIVE'

  const policyLabel =
    recordingEnabledDefault === true
      ? 'Your local preference is to record services by default.'
      : 'Your local preference is not to record by default.'

  const showConsentDisclosure = recordAudio || trigger === 'record-audio'
  const showDontAskAgain = !(isAlreadyActive && trigger === 'record-audio')

  const title =
    isAlreadyActive && trigger === 'record-audio'
      ? 'Service recording'
      : trigger === 'auto-live' || trigger === 'auto-transcription'
        ? 'Start service?'
        : 'Start service'

  const confirmLabel =
    isAlreadyActive && trigger === 'record-audio'
      ? recordAudio
        ? 'Start recording'
        : 'Continue without recording'
      : recordAudio
        ? 'Start & Record'
        : 'Start Service'

  return (
    <Modal
      isOpen={open}
      onClose={close}
      title={title}
      size="sm"
      footer={
        <>
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={busy}
            data-testid="service-start-review-preflight"
            onClick={() => void useProductionPreflightStore.getState().openAnytime()}
          >
            Review Preflight
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={busy || !pendingTitle.trim()}
            data-testid="service-start-confirm"
            onClick={() => void confirm()}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-md text-sm text-text-secondary">
        {isAlreadyActive && trigger === 'record-audio' ? (
          <p className="text-xs text-text-secondary">
            Confirm audio recording for the active service.
          </p>
        ) : trigger === 'explicit' && !pendingPlanId ? (
          <Input
            label="Service title"
            value={pendingTitle}
            disabled={busy}
            onChange={(event) => setPendingTitle(event.target.value)}
          />
        ) : (
          <p className="text-xs text-text-secondary">
            Start <span className="font-semibold text-text-primary">{pendingTitle}</span> to track
            service events, cues, and optional local audio recording.
          </p>
        )}

        <div className="flex items-center justify-between gap-sm rounded-md border border-border-subtle px-sm py-xs">
          <span className="text-xs font-semibold text-text-secondary">Also record audio</span>
          <Switch
            checked={recordAudio}
            onCheckedChange={setRecordAudio}
            aria-label="Also record audio"
            data-testid="service-start-record-toggle"
          />
        </div>

        {showConsentDisclosure ? (
          <div
            className="flex flex-col gap-2xs rounded-md border border-border-subtle bg-background-secondary/40 px-sm py-xs text-xs"
            data-testid="recording-policy-disclosure"
          >
            <p className="text-text-secondary leading-snug">
              Recordings are saved locally as compact .m4a audio under the app data folder and are
              never uploaded automatically.
            </p>
            <p className="text-[11px] font-semibold text-text-primary">{policyLabel}</p>
            {!isAlreadyActive ? (
              <label className="mt-2xs flex items-center gap-xs text-xs text-text-primary cursor-pointer select-none">
                <Checkbox
                  checked={saveTranscript}
                  onCheckedChange={(checked) => setSaveTranscript(checked === true)}
                  data-testid="service-start-save-transcript"
                />
                <span>Save transcript locally for this service</span>
              </label>
            ) : null}
          </div>
        ) : null}

        {showDontAskAgain ? (
          <label className="flex items-center gap-xs text-xs text-text-secondary cursor-pointer select-none">
            <Checkbox
              checked={dontAskAgain}
              onCheckedChange={(checked) => setDontAskAgain(checked === true)}
              data-testid="service-start-dont-ask-again"
            />
            <span>Don&apos;t ask again on auto-start</span>
          </label>
        ) : null}

        {error ? (
          <p className="text-xs text-action-danger" role="alert" data-testid="service-start-error">
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  )
}
