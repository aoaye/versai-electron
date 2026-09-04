import React from 'react'
import type { SpeakerStalePreview } from '../../../../shared/serviceUnderstanding/review/previewDownstreamStale'
import { Button, Modal } from '../ui'

export interface SpeakerStaleWarningProps {
  preview: SpeakerStalePreview | null
  onDismiss: () => void
}

/**
 * Non-mutating warning: speaker-dependent derivatives (facts, notes) may be
 * out of date after this reviewer edit. Reviewer must trigger a rebuild
 * elsewhere — VRS-278 refuses to silently rewrite downstream data.
 */
export function SpeakerStaleWarning({
  preview,
  onDismiss
}: SpeakerStaleWarningProps): React.ReactElement | null {
  if (!preview || preview.staleDomains.length === 0) return null

  return (
    <Modal
      isOpen={true}
      onClose={onDismiss}
      title="Speaker edit may affect downstream analysis"
      size="sm"
      contentProps={{ 'data-testid': 'speaker-stale-warning' }}
      footer={
        <Button
          variant="primary"
          size="sm"
          onClick={onDismiss}
          aria-label="Dismiss speaker stale warning"
          data-testid="speaker-stale-warning-dismiss"
        >
          Got it
        </Button>
      }
    >
      <div className="flex flex-col gap-xs text-[10px] text-text-secondary">
        <p>
          Your last speaker edit (
          <span className="font-medium">{preview.reason.replaceAll('_', ' ')}</span>) changed data
          that other analyses depend on. Nothing has been rewritten automatically — trigger a
          rebuild in the relevant panel when you&apos;re ready.
        </p>
        <ul className="list-disc space-y-[2px] pl-md text-text-primary">
          {preview.staleDomains.map((domain) => (
            <li key={domain}>
              <span className="uppercase tracking-wide text-text-muted">{domain}</span>
            </li>
          ))}
        </ul>
        {preview.warnings.length > 0 ? (
          <ul className="space-y-[2px] rounded-sm border border-border-subtle bg-surface-muted p-2xs text-text-muted">
            {preview.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </Modal>
  )
}
