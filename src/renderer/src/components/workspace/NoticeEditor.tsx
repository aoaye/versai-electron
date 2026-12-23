import { useEffect, useState } from 'react'
import { Button, Input, SegmentedControl, Textarea } from '../ui'
import {
  defaultNotice,
  noticeDraftSchema,
  type NoticeDraft,
  type PublishedNotice
} from '../../../../shared/production'
import { NoticeBanner } from './NoticeBanner'

export function CurrentNotice({ notice }: { notice: PublishedNotice }): React.JSX.Element {
  const [remaining, tick] = useState(() =>
    Math.max(0, Math.ceil((notice.expiresAt - Date.now()) / 1000))
  )
  useEffect(() => {
    const timer = setInterval(
      () => tick(Math.max(0, Math.ceil((notice.expiresAt - Date.now()) / 1000))),
      250
    )
    return () => clearInterval(timer)
  }, [notice.expiresAt])
  return (
    <div className="rounded-md bg-background-secondary p-sm space-y-xs">
      <div className="flex items-center justify-between font-semibold">
        <span>Current notice</span>
        <span role="timer" className="tabular-nums">
          {remaining}s left
        </span>
      </div>
      <p dir="auto" className="[overflow-wrap:anywhere]">
        {notice.text}
      </p>
    </div>
  )
}

export function NoticeEditor({
  valid,
  running,
  publish
}: {
  valid: boolean
  running: boolean
  publish: (draft: NoticeDraft) => void
}): React.JSX.Element {
  const [draft, edit] = useState(defaultNotice)
  const parsed = noticeDraftSchema.safeParse(draft)
  const durationValid = noticeDraftSchema.shape.seconds.safeParse(draft.seconds).success
  return (
    <div className="space-y-xs">
      <div className="flex justify-between font-semibold">
        <label htmlFor="public-notice">Public notice</label>
        <span className="text-text-secondary">{draft.text.length}/120</span>
      </div>
      <Textarea
        id="public-notice"
        dir="auto"
        rows={2}
        className="min-h-14 resize-none [field-sizing:content] [overflow-wrap:anywhere]"
        maxLength={120}
        value={draft.text}
        placeholder="Enter an announcement"
        onChange={(event) => edit({ ...draft, text: event.target.value.replace(/[\r\n]+/g, ' ') })}
      />
      <div className="flex items-center justify-between gap-xs">
        <span className="font-semibold">{running ? 'Next notice preview' : 'Private preview'}</span>
        <label className="flex items-center gap-xs">
          Seconds
          <Input
            className="w-20"
            type="number"
            min={1}
            max={300}
            step={1}
            aria-invalid={!durationValid}
            value={draft.seconds || ''}
            onChange={(e) => edit({ ...draft, seconds: Number(e.target.value) })}
          />
        </label>
      </div>
      {!durationValid && <p role="alert">Enter a whole number from 1 to 300 seconds.</p>}
      <div
        data-notice-preview
        className="relative mx-auto w-full max-w-[clamp(12rem,29vh,20rem)] aspect-video rounded-md bg-slate-500 [container-type:size]"
      >
        <NoticeBanner notice={{ ...draft, text: draft.text.trim() || 'Your message' }} />
      </div>
      <div className="grid grid-cols-[auto_1fr] items-center gap-xs">
        <span>Position</span>
        <SegmentedControl
          aria-label="Notice position"
          value={draft.position}
          fullWidth
          items={[
            { id: 'top', label: 'Top' },
            { id: 'bottom', label: 'Bottom' }
          ]}
          onChange={(v) => edit({ ...draft, position: v === 'top' ? 'top' : 'bottom' })}
        />
        <span>Text size</span>
        <SegmentedControl
          aria-label="Notice text size"
          value={draft.size}
          fullWidth
          items={[
            { id: 'standard', label: 'Standard' },
            { id: 'large', label: 'Large' }
          ]}
          onChange={(v) => edit({ ...draft, size: v === 'large' ? 'large' : 'standard' })}
        />
        <span>Background</span>
        <SegmentedControl
          aria-label="Notice background"
          value={draft.contrast}
          fullWidth
          items={[
            { id: 'dark', label: 'Dark' },
            { id: 'light', label: 'Light' }
          ]}
          onChange={(v) => edit({ ...draft, contrast: v === 'light' ? 'light' : 'dark' })}
        />
      </div>
      <Button
        className="w-full"
        disabled={!valid || !parsed.success}
        onClick={() => {
          if (parsed.success) publish(parsed.data)
        }}
      >
        {running ? 'Replace notice' : 'Send notice'}
      </Button>
    </div>
  )
}
