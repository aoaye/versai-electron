import React, { useEffect, useRef, useState } from 'react'
import type { VoiceSplitPreview } from '../../../../shared/ipc/versaiApi'
import { Button, useToast } from '../ui'

export interface VoiceSplitContext {
  serviceRunId: string
  diarizationRunId: string
  playExample: (startSeconds: number, endSeconds: number) => () => void
  refresh: () => void
}

interface Props extends VoiceSplitContext {
  clusterId: string
  label: string
  focusMenu: () => void
  dismiss: () => void
}

type Review =
  | { status: 'pending' }
  | { status: 'ready'; preview: VoiceSplitPreview }
  | { status: 'applying' }
  | { status: 'error'; message: string }

function validPreview(data?: VoiceSplitPreview): data is VoiceSplitPreview {
  return (
    !!data &&
    typeof data.previewId === 'string' &&
    !!data.previewId &&
    Number.isSafeInteger(data.excludedCount) &&
    data.excludedCount >= 0 &&
    Array.isArray(data.groups) &&
    data.groups.length === 2 &&
    data.groups.every(
      (group) =>
        Number.isSafeInteger(group?.count) &&
        group.count >= 2 &&
        Number.isFinite(group.startSeconds) &&
        group.startSeconds >= 0 &&
        Number.isFinite(group.endSeconds) &&
        group.endSeconds > group.startSeconds
    )
  )
}

export function VoiceSplitReview({
  serviceRunId,
  diarizationRunId,
  clusterId,
  label,
  playExample,
  refresh,
  focusMenu,
  dismiss
}: Props): React.ReactElement {
  const { toast } = useToast()
  const [review, setReview] = useState<Review>({ status: 'pending' })
  const stop = useRef<(() => void) | null>(null)
  const current = useRef<string | null>(null)
  const applying = useRef(false)

  useEffect(() => {
    const requestId = crypto.randomUUID()
    current.current = requestId
    const api = window.api.speakerDiarization
    async function preview(): Promise<void> {
      try {
        const response = await api.previewVoiceSplit({
          requestId,
          serviceRunId,
          diarizationRunId,
          clusterId
        })
        if (current.current !== requestId) return
        if (!response.success || !validPreview(response.data)) {
          setReview({
            status: 'error',
            message: response.error?.message || 'Could not separate two voices reliably.'
          })
          return
        }
        setReview({ status: 'ready', preview: response.data })
      } catch {
        if (current.current === requestId)
          setReview({ status: 'error', message: 'Could not analyse this recording. Try again.' })
      }
    }
    // StrictMode can dispose a newly mounted review before its first request.
    queueMicrotask(() => {
      if (current.current === requestId) void preview()
    })
    return () => {
      current.current = null
      stop.current?.()
      if (!applying.current) void api.cancelVoiceSplit({ requestId }).catch(() => undefined)
    }
  }, [serviceRunId, diarizationRunId, clusterId])

  async function apply(previewId: string): Promise<void> {
    if (applying.current || !current.current) return
    stop.current?.()
    focusMenu()
    applying.current = true
    setReview({ status: 'applying' })
    try {
      const result = await window.api.speakerDiarization.applyVoiceSplit({ previewId })
      if (!current.current) return
      if (result.success && result.data === true) {
        dismiss()
        toast('Split into two speakers.', 'success')
      } else {
        applying.current = false
        setReview({
          status: 'error',
          message: result.error?.message || 'The preview may have expired. Preview the split again.'
        })
      }
    } catch {
      applying.current = false
      if (current.current)
        setReview({
          status: 'error',
          message: 'Could not confirm the split. Check the speaker list and try again.'
        })
    } finally {
      // Dismissing the menu cannot undo an already submitted confirmation.
      refresh()
    }
  }

  return (
    <div className="flex flex-col gap-2 text-xs text-text-secondary">
      <strong className="text-text-primary">Split {label} into two speakers?</strong>
      {review.status === 'pending' && <p role="status">Comparing voices on this device…</p>}
      {review.status === 'applying' && <p role="status">Saving speakers…</p>}
      {review.status === 'error' && <p role="alert">{review.message}</p>}
      {review.status === 'ready' && (
        <>
          <p role="status">
            Listen before confirming. {review.preview.excludedCount} turns excluded.
          </p>
          {review.preview.groups.map(({ count, startSeconds, endSeconds }, index) => (
            <div key={index} className="flex items-center justify-between">
              <span>
                Voice {index + 1} · {count} turns
              </span>
              <Button
                type="button"
                size="xs"
                variant="ghost"
                aria-label={`Play voice ${index + 1} example`}
                data-testid={`voice-split-example-${index + 1}`}
                onClick={() => {
                  stop.current?.()
                  stop.current = playExample(startSeconds, endSeconds)
                }}
              >
                Play example
              </Button>
            </div>
          ))}
        </>
      )}
      <div className="flex justify-end gap-2">
        <Button
          type="button"
          size="xs"
          variant="ghost"
          autoFocus
          disabled={review.status === 'applying'}
          data-testid="cancel-voice-split"
          onClick={dismiss}
        >
          {review.status === 'error' ? 'Back' : 'Cancel'}
        </Button>
        {review.status === 'ready' && (
          <Button
            type="button"
            size="xs"
            variant="primary"
            data-testid="confirm-voice-split"
            onClick={() => void apply(review.preview.previewId)}
          >
            Confirm split
          </Button>
        )}
      </div>
    </div>
  )
}
