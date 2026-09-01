import React from 'react'
import type { CapabilityExplanation } from '../../../../shared/capabilities/enforce'
import { formatCapabilityLockMessage } from '../../../../shared/capabilities/enforce'

export interface CapabilityLockHintProps {
  explanation: CapabilityExplanation
  /** Optional className for the hint text. */
  className?: string
  /** Optional id for aria-describedby from the locked control. */
  id?: string
}

/**
 * Accessible, non-modal capability lock hint (VRS-187).
 * Does not trap focus or interrupt live shortcuts.
 */
export function CapabilityLockHint({
  explanation,
  className,
  id
}: CapabilityLockHintProps): React.ReactElement | null {
  if (explanation.available) return null
  const message = formatCapabilityLockMessage(explanation)
  if (!message) return null

  return (
    <p
      id={id}
      className={className ?? 'text-text-secondary mt-1 text-xs'}
      role="status"
      aria-live="polite"
      data-capability-key={explanation.key}
      data-capability-reason={explanation.reason}
      title={message}
    >
      {message}
      {explanation.upgradeUrl && explanation.reason === 'not_entitled' ? (
        <>
          {' '}
          <a
            className="text-text-primary underline"
            href={explanation.upgradeUrl}
            target="_blank"
            rel="noreferrer"
          >
            Manage entitlement
          </a>
        </>
      ) : null}
    </p>
  )
}
