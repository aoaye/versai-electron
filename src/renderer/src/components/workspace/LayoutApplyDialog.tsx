import { useMemo, useState } from 'react'
import {
  assertLayoutPlanApplicable,
  planLayoutApplication,
  summarizeLayoutPlan,
  type LayoutApplyMode,
  type NativeSlide,
  type NativeSlideLayout
} from '../../../../shared/slideDocuments'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'

export interface LayoutApplyDialogProps {
  isOpen: boolean
  onClose: () => void
  slide: NativeSlide
  layout: NativeSlideLayout
  onApply: (planMode: LayoutApplyMode, confirmDestructive: boolean) => void
}

/**
 * Preview + confirm layout application. Core Free — never silently deletes authored content.
 */
export function LayoutApplyDialog({
  isOpen,
  onClose,
  slide,
  layout,
  onApply
}: LayoutApplyDialogProps): React.JSX.Element {
  const [mode, setMode] = useState<LayoutApplyMode>('mapPlaceholders')
  const [confirmDestructive, setConfirmDestructive] = useState(false)

  const plan = useMemo(
    () =>
      planLayoutApplication(slide, layout, {
        mode,
        confirmDestructive
      }),
    [slide, layout, mode, confirmDestructive]
  )

  const summary = summarizeLayoutPlan(plan)

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Apply layout: ${layout.name}`} footer={null}>
      <div
        className="flex flex-col gap-sm"
        data-testid="layout-apply-dialog"
        data-capability-gate="none"
      >
        <p className="text-xs text-text-secondary">{summary}</p>
        <div className="flex flex-col gap-2xs">
          {(
            [
              ['mapPlaceholders', 'Map placeholders'],
              ['replace', 'Replace slide contents'],
              ['duplicateSlide', 'Duplicate as new slide']
            ] as const
          ).map(([value, label]) => (
            <label key={value} className="flex items-center gap-xs text-xs text-text-primary">
              {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: native radio for mode choice */}
              <input
                type="radio"
                name="layout-mode"
                checked={mode === value}
                onChange={() => {
                  setMode(value)
                  setConfirmDestructive(false)
                }}
              />
              {label}
            </label>
          ))}
        </div>
        {plan.requiresDestructiveConfirm ? (
          <label className="flex items-start gap-xs text-xs text-status-danger">
            {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: native confirm checkbox */}
            <input
              type="checkbox"
              checked={confirmDestructive}
              onChange={(event) => setConfirmDestructive(event.target.checked)}
            />
            For map placeholders, leave unchecked to keep unmatched content. Check to remove{' '}
            {plan.unmatchedAuthoredElementIds.length} unmatched element
            {plan.unmatchedAuthoredElementIds.length === 1 ? '' : 's'} (replace always removes).
          </label>
        ) : null}
        <div className="flex justify-end gap-xs mt-sm">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            data-testid="layout-apply-confirm"
            onClick={() => {
              try {
                assertLayoutPlanApplicable(plan, confirmDestructive)
                onApply(mode, confirmDestructive)
                onClose()
              } catch (error) {
                console.error(error)
              }
            }}
          >
            Apply
          </Button>
        </div>
      </div>
    </Modal>
  )
}
