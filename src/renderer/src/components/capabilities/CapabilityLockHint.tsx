import React, { useCallback, useState } from 'react'
import type { CapabilityExplanation } from '../../../../shared/capabilities/enforce'
import { formatCapabilityLockMessage } from '../../../../shared/capabilities/enforce'
import { useEntitlementStore } from '../../stores/entitlementStore'
import { canSelfManageBilling } from '../../../../shared/entitlements'
import { Button } from '../ui'

export interface CapabilityLockHintProps {
  explanation: CapabilityExplanation
  /** Optional className for the hint text. */
  className?: string
  /** Optional id for aria-describedby from the locked control. */
  id?: string
}

/**
 * Accessible, non-modal capability lock hint (VRS-187 / VRS-189).
 * Manage links open via validated main IPC — never raw navigation.
 * Does not trap focus or interrupt live shortcuts.
 */
export function CapabilityLockHint({
  explanation,
  className,
  id
}: CapabilityLockHintProps): React.ReactElement | null {
  const product = useEntitlementStore((s) => s.snapshot.product)
  const [busy, setBusy] = useState(false)
  const [openError, setOpenError] = useState<string | null>(null)

  const message = formatCapabilityLockMessage(explanation)
  const showManage =
    !explanation.available &&
    Boolean(explanation.upgradeUrl) &&
    explanation.reason === 'not_entitled' &&
    canSelfManageBilling(product)
  const showOrgGuidance =
    !explanation.available &&
    explanation.reason === 'not_entitled' &&
    product.billingManagedBy === 'organization'

  const openManage = useCallback(async () => {
    const url = explanation.upgradeUrl
    if (!url || busy) return
    setBusy(true)
    setOpenError(null)
    try {
      const res = await window.api.app.openExternal(url)
      if (!res.success) {
        setOpenError(res.error?.message ?? 'Could not open manage link')
      }
    } catch (err) {
      setOpenError(err instanceof Error ? err.message : 'Could not open manage link')
    } finally {
      setBusy(false)
    }
  }, [busy, explanation.upgradeUrl])

  if (explanation.available) return null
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
      {showManage ? (
        <>
          {' '}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="inline h-auto min-h-0 px-0 py-0 text-xs text-text-primary underline"
            onClick={() => void openManage()}
            disabled={busy}
            data-testid="capability-manage-link"
          >
            {busy ? 'Opening…' : 'Manage entitlement'}
          </Button>
        </>
      ) : null}
      {showOrgGuidance ? (
        <> Ask your organization administrator to change this entitlement.</>
      ) : null}
      {openError ? (
        <span className="block text-status-danger mt-3xs" role="alert">
          {openError}
        </span>
      ) : null}
    </p>
  )
}
