import { useState, useRef } from 'react'
import { Button, Textarea } from '../../ui'
import {
  MAX_CUSTOM_HOTWORDS,
  MAX_RAW_CUSTOM_HOTWORDS_CHARS,
  parseCustomHotwords,
  serializeCustomHotwords
} from '../../../../../shared/transcription/customHotwords'
import { SettingsFieldLabel } from './SettingsSectionChrome'

export function HotwordInput({
  value,
  onChange
}: {
  value: string
  onChange: (raw: string) => void
}): React.JSX.Element {
  const [draft, setDraft] = useState('')
  const [warning, setWarning] = useState('')
  const input = useRef<HTMLTextAreaElement>(null)
  const entries = parseCustomHotwords(value).entries
  const combined = parseCustomHotwords(value + '\n' + draft)
  const commit = (text: string): void => {
    if (
      text
        .split(/\r?\n/)
        .some(
          (line) =>
            line.trim() && !line.trim().startsWith('#') && !parseCustomHotwords(line).entries.length
        )
    ) {
      setWarning('Enter a term or use Name = spoken alias.')
      return
    }
    const parsed = parseCustomHotwords(value + '\n' + text)
    if (parsed.truncatedCount || value.length + 1 + text.length > MAX_RAW_CUSTOM_HOTWORDS_CHARS) {
      setWarning('Vocabulary is full. Remove entries or shorten your list.')
      return
    }
    const next = serializeCustomHotwords(parsed.entries)
    if (next.length > MAX_RAW_CUSTOM_HOTWORDS_CHARS) {
      setWarning('Shorten the list to save.')
      return
    }
    setDraft('')
    setWarning('')
    if (next !== value) onChange(next)
  }
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SettingsFieldLabel
          htmlFor="live-custom-hotwords-input"
          label="Custom hotwords & vocabulary"
          tooltip="Help recognition with names and local terms. Paste one entry per line to keep multiple spoken aliases together."
        />
        <span
          className="text-[11px] tabular-nums text-text-secondary"
          data-testid="live-custom-hotwords-count"
        >
          {combined.entries.length} / {MAX_CUSTOM_HOTWORDS}
        </span>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-xs rounded-md border border-border-subtle bg-background p-xs focus-within:border-action-primary">
        {entries.map((entry) => (
          <span
            key={entry.canonical}
            className="flex max-w-full items-center gap-xs rounded-md bg-background-secondary pl-sm text-xs text-text-primary"
          >
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {serializeCustomHotwords([entry])}
            </span>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              className="shrink-0"
              aria-label={'Remove ' + entry.canonical}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange(serializeCustomHotwords(entries.filter((e) => e !== entry)))
                input.current?.focus()
              }}
            >
              ×
            </Button>
          </span>
        ))}
        <Textarea
          ref={input}
          rows={1}
          className="min-h-8 min-w-0 flex-[1_1_12rem] resize-none border-0 py-1.5 text-xs shadow-none focus-visible:ring-0 md:text-xs"
          id="live-custom-hotwords-input"
          data-testid="live-custom-hotwords-input"
          placeholder="Add a name or term"
          value={draft}
          aria-describedby="hotword-instructions"
          onChange={(e) => {
            setDraft(e.target.value)
            setWarning('')
          }}
          onBlur={() => {
            if (draft) commit(draft)
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault()
              e.stopPropagation()
              commit(draft)
            }
          }}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 text-[11px] text-text-secondary" id="hotword-instructions">
          {combined.truncatedCount > 0
            ? combined.truncatedCount +
              ' extra entries over the 100-entry limit. Shorten the list to save.'
            : 'Press comma or Enter to add. For aliases use Name = spoken form.'}
        </span>
        <Button
          type="button"
          size="xs"
          variant="secondary"
          disabled={!draft.trim()}
          data-testid="live-custom-hotwords-save"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => commit(draft)}
        >
          Add
        </Button>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          disabled={!draft && !entries.length}
          data-testid="live-custom-hotwords-clear"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setDraft('')
            setWarning('')
            onChange('')
          }}
        >
          Clear all
        </Button>
      </div>
      {warning && (
        <p role="alert" className="text-xs text-status-danger">
          {warning}
        </p>
      )}
    </>
  )
}
