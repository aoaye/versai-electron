import React, { useEffect, useRef, useState } from 'react'
import { operatorCommandBus } from '../../commands/operatorCommandBus'
import {
  Button,
  Textarea,
  Select,
  SelectTrigger,
  SelectValue,
  SelectItem,
  SelectContent
} from '../ui'
import {
  buildSourceDocument,
  type SourceAtom
} from '../../../../shared/structuredGeneration/sourceSpans'
import type { CopyeditResult } from '../../../../shared/structuredGeneration/tasks/lyricCopyedit'
import { isSongAuthoringTaskEnabled } from '../../../../shared/structuredGeneration/modelCapabilities'
import {
  suggestLyricCorrections,
  phraseLines,
  type ReviewSuggestion,
  type VocalNote
} from '../../../../shared/songModel/lyricReview'
import type { RecordingLyrics } from '../../../../shared/songModel/prepareLyrics'

interface Props {
  text: string
  reference: string
  marker: string
  recording: RecordingLyrics | null
  notes: VocalNote[]
  onChange: (text: string) => void
  onNote: (note: VocalNote) => void
  onReference: (value: string) => void
  busy: boolean
}
export function LyricReviewTools({
  text,
  reference,
  marker,
  recording,
  notes,
  onChange,
  onNote,
  onReference,
  busy
}: Props): React.JSX.Element {
  const [glossary, setGlossary] = useState(
    () => localStorage.getItem('songEditor.lyricGlossary') ?? ''
  )
  const [suggestions, setSuggestions] = useState<ReviewSuggestion[]>([])
  const [version, setVersion] = useState('')
  const [status, setStatus] = useState('')
  const [running, setRunning] = useState(false)
  const [available, setAvailable] = useState(false)
  const [preview, setPreview] = useState('')
  const [row, setRow] = useState(0)
  const [role, setRole] = useState<VocalNote['role']>('leader')
  const alive = useRef(true)
  const rows = text.split('\n')
  useEffect(() => {
    alive.current = true
    void window.api?.structuredGeneration
      ?.listModels?.()
      .then((r) => {
        if (alive.current && r.success && r.data)
          setAvailable(isSongAuthoringTaskEnabled(r.data, 'lyric-copyedit'))
      })
      .catch(() => {})
    return () => {
      alive.current = false
    }
  }, [])
  async function review(ai: boolean): Promise<void> {
    setRunning(true)
    setVersion(text)
    setPreview('')
    setStatus('')
    const proposed = suggestLyricCorrections(text, glossary, reference)
    setSuggestions(proposed)
    try {
      if (ai) {
        const groups: SourceAtom[][] = []
        let chunk: SourceAtom[] = []
        let length = 0
        rows.forEach((value, i) => {
          if (!value.trim() || value.trim() === marker.trim()) return
          if (value.length > 2400)
            throw new Error('Split the long passage into lyric lines before requesting AI review.')
          if (chunk.length === 8 || length + value.length > 1500) {
            if (chunk.length) groups.push(chunk)
            chunk = []
            length = 0
          }
          chunk.push({ id: 'L' + i, text: value })
          length += value.length
        })
        if (chunk.length) groups.push(chunk)
        for (const [index, atoms] of groups.entries()) {
          if (!alive.current) return
          setStatus('Reviewing passage ' + (index + 1) + ' of ' + groups.length)
          const response = await window.api.structuredGeneration.run({
            taskId: 'lyric-copyedit',
            input: { document: buildSourceDocument(atoms), glossary },
            priority: 'interactive'
          })
          if (!alive.current) return
          if (!response.success || !response.data?.ok)
            throw new Error(
              response.data?.errors?.join(' · ') ||
                response.error?.message ||
                'Local AI review failed.'
            )
          const output = response.data.output as CopyeditResult
          for (const edit of output.edits) {
            const index = Number(edit.line.slice(1)),
              before = rows[index]
            if (
              before === undefined ||
              (before === edit.replacement &&
                ['capitalization', 'spelling', 'punctuation', 'OCR'].includes(edit.kind))
            )
              continue
            if (
              !proposed.some(
                (s) => s.row === index && s.after === edit.replacement && s.kind === edit.kind
              )
            )
              proposed.push({
                row: index,
                before,
                after: edit.replacement,
                kind: edit.kind,
                reason: 'Local AI · ' + edit.kind
              })
          }
          setSuggestions([...proposed])
        }
      }
      setStatus(
        proposed.length ? proposed.length + ' suggestions to review.' : 'No corrections suggested.'
      )
    } catch (err) {
      if (alive.current) setStatus(err instanceof Error ? err.message : 'Review failed.')
    } finally {
      if (alive.current) setRunning(false)
    }
  }
  async function suggestBreaks(): Promise<void> {
    setRunning(true)
    try {
      const { dictionary } = await import('cmu-pronouncing-dictionary')
      if (!alive.current) return
      const formatted = phraseLines(text, recording?.cues ?? [], reference, marker, dictionary)
      setPreview(formatted === text ? '' : formatted)
      setSuggestions([])
      setVersion(text)
      setStatus(
        formatted === text
          ? 'Current line breaks already match the suggestion.'
          : 'Review suggested line breaks.'
      )
    } catch {
      if (alive.current) setStatus('Could not load the pronunciation dictionary.')
    } finally {
      if (alive.current) setRunning(false)
    }
  }
  function applyRow(index: number, value: string): void {
    const next = rows.slice()
    if (value) next[index] = value
    else next.splice(index, 1)
    const draft = next.join('\n')
    onChange(draft)
    setVersion(draft)
    setSuggestions((items) =>
      items
        .filter((s) => s.row !== index)
        .map((s) => (!value && s.row > index ? { ...s, row: s.row - 1 } : s))
    )
  }
  function annotate(index: number, role: VocalNote['role']): void {
    if (!rows[index]?.trim()) return
    onNote({ row: index, text: rows[index], role })
    if (role === 'omit') applyRow(index, '')
  }
  return (
    <details>
      <summary>Review wording, phrasing and vocal parts</summary>
      <div className="flex flex-col gap-sm">
        <label>
          Church glossary and capitalization (one original =&gt; preferred spelling per line)
          <Textarea
            value={glossary}
            maxLength={700}
            onChange={(e) => {
              setGlossary(e.target.value)
              localStorage.setItem('songEditor.lyricGlossary', e.target.value)
            }}
          />
        </label>
        <label>
          Reference lyrics for comparison{' '}
          <Textarea value={reference} onChange={(e) => onReference(e.target.value)} />
        </label>
        <div className="flex flex-wrap gap-xs">
          <Button
            variant="secondary"
            disabled={busy || running || !text.trim()}
            onClick={() => void review(false)}
          >
            Check wording
          </Button>
          <Button
            variant="secondary"
            disabled={busy || running || !available || !text.trim()}
            title={
              available
                ? 'Review with the local assistant'
                : 'Enable a compatible writing model in AI settings'
            }
            onClick={() => void review(true)}
          >
            Review with local AI
          </Button>
          <Button
            variant="secondary"
            disabled={busy || running || !text.trim()}
            onClick={() => void suggestBreaks()}
          >
            Suggest line breaks
          </Button>
        </div>
        {!available && (
          <p className="text-xs text-text-secondary">
            For AI review, enable a compatible writing model in AI settings. Wording checks and line
            breaks work offline.{' '}
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="h-auto p-0 font-medium text-accent-primary hover:bg-transparent hover:underline"
              onClick={() =>
                void operatorCommandBus.dispatch({
                  commandId: 'app.open_settings',
                  source: 'ui',
                  params: { row: 'local-ai-assistant' }
                })
              }
            >
              Manage AI models →
            </Button>
          </p>
        )}
        {status && <p role="status">{status}</p>}
        {version === text && preview && (
          <>
            <pre className="whitespace-pre-wrap">{preview}</pre>
            <Button
              onClick={() => {
                onChange(preview)
                setPreview('')
              }}
            >
              Use these line breaks
            </Button>
          </>
        )}
        {version === text &&
          suggestions.map((s, i) => (
            <div key={s.row + ':' + i} className="border-b border-border-subtle py-xs">
              <p>
                Line {s.row + 1} · {s.reason}
              </p>
              <p>{s.before}</p>
              {s.after !== s.before ? (
                <>
                  <p>{s.after}</p>
                  <Button size="sm" disabled={running} onClick={() => applyRow(s.row, s.after)}>
                    Accept correction
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    size="sm"
                    disabled={running}
                    onClick={() => annotate(s.row, s.kind === 'section' ? 'section' : 'leader')}
                  >
                    {s.kind === 'section' ? 'Mark section' : 'Mark leader'}
                  </Button>
                  <Button size="sm" disabled={running} onClick={() => annotate(s.row, 'omit')}>
                    Omit from projection
                  </Button>
                </>
              )}
              <Button
                size="sm"
                variant="ghost"
                disabled={running}
                onClick={() => setSuggestions((items) => items.filter((entry) => entry !== s))}
              >
                Keep original
              </Button>
            </div>
          ))}
        <div className="flex gap-xs">
          <Select value={String(row)} onValueChange={(v) => setRow(Number(v))}>
            <SelectTrigger aria-label="Line to annotate">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {rows.map((line, i) => (
                <SelectItem key={i} value={String(i)}>
                  Line {i + 1} · {line.slice(0, 40)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={role} onValueChange={(v) => setRole(v as typeof role)}>
            <SelectTrigger aria-label="Vocal part">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(['leader', 'congregation', 'backing', 'section', 'omit'] as const).map((item) => (
                <SelectItem key={item} value={item}>
                  {item}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            disabled={running || busy || !rows[row]?.trim()}
            onClick={() => annotate(row, role)}
          >
            Apply annotation
          </Button>
        </div>
        {notes.length > 0 && (
          <ul>
            {notes.map((n, i) => (
              <li key={i}>
                {n.role} · {n.text}
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  )
}
