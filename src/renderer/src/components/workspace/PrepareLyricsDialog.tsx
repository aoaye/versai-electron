import { newSongModelId } from '../../../../shared/songModel/ids'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Button,
  Dialog,
  Input,
  Select,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SelectContent,
  Textarea,
  Checkbox
} from '../ui'
import {
  editorLyricPageText,
  previewLyricPages,
  structureWithReviewedPages,
  type LyricSearchMatch,
  type RecordingLyrics
} from '../../../../shared/songModel/prepareLyrics'
import type { PersistedSongStructure } from '../../../../shared/songModel/types'

type Props = {
  structure: PersistedSongStructure
  title: string
  onApply: (structure: PersistedSongStructure, title: string) => void
  onClose: () => void
}

export function PrepareLyricsDialog({
  structure,
  title,
  onApply,
  onClose
}: Props): React.JSX.Element {
  const [initialText] = useState(() => editorLyricPageText(structure))
  const [text, setText] = useState(initialText)
  const [songName, setSongName] = useState(title)
  const [marker, setMarker] = useState(() => localStorage.getItem('songEditor.splitMarker') ?? '')
  const [keepPages, setKeepPages] = useState(
    () => localStorage.getItem('songEditor.keepPages') === 'true'
  )
  const [lineInput, setLineInput] = useState(
    () => localStorage.getItem('songEditor.preferredLines') ?? '3'
  )
  const preferredLines = Number(lineInput)
  const validLines = Number.isSafeInteger(preferredLines) && preferredLines > 0
  const activeRequest = useRef<string | null>(null)
  useEffect(
    () => () => {
      if (activeRequest.current) window.api.cancelRecordingLyrics(activeRequest.current)
    },
    []
  )
  const [method, setMethod] = useState<
    'captions' | 'ocr' | 'audio' | 'youtube' | 'youtube-screen' | 'youtube-audio'
  >('captions')
  const remote = method === 'youtube' || method === 'youtube-screen' || method === 'youtube-audio'
  const [mediaUrl, setMediaUrl] = useState('')
  const [url, setUrl] = useState('')
  const [brightText, setBrightText] = useState(true)
  const [artist, setArtist] = useState('')
  const [matches, setMatches] = useState<LyricSearchMatch[]>([])
  const [onlineSource, setOnlineSource] = useState('')
  const [language, setLanguage] = useState('en')
  const [busy, setBusy] = useState(false)
  const [recording, setRecording] = useState<RecordingLyrics | null>(null)
  const [error, setError] = useState('')
  const pages = useMemo(
    () =>
      validLines || keepPages
        ? previewLyricPages(text, marker, keepPages, keepPages ? 1 : preferredLines)
        : [],
    [text, marker, keepPages, preferredLines, validLines]
  )
  async function search(): Promise<void> {
    setBusy(true)
    setError('')
    setMatches([])
    try {
      const results = await window.api.searchOnlineLyrics(songName, artist)
      setMatches(results)
      if (!results.length) setError('No matching lyrics found. Try a different title or artist.')
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Online lookup failed.')
    } finally {
      setBusy(false)
    }
  }
  function selectMatch(match: LyricSearchMatch): void {
    if (text.trim() && !window.confirm('Replace this draft with the selected lyrics?')) return
    setText(match.text)
    setSongName(match.title)
    setRecording(null)
    setMatches([])
    setOnlineSource('LRCLIB · ' + match.title + ' · ' + match.artist + ' · record ' + match.id)
  }
  async function load(): Promise<void> {
    if (
      text.trim() &&
      text !== initialText &&
      !window.confirm('Replace the current draft with lyrics from a recording?')
    )
      return
    setBusy(true)
    setError('')
    try {
      const id = newSongModelId()
      activeRequest.current = id
      const result = await window.api.recordingLyrics(
        remote
          ? { id, method, url, language, brightText }
          : { id, method, brightText, mediaUrl: mediaUrl.trim() }
      )
      if (activeRequest.current !== id) return
      if (!result) return
      setOnlineSource('')
      setRecording(result)
      const separator = keepPages ? '\n\n' : '\n'
      setText(result.cues.map((cue) => cue.lines.join('\n')).join(separator))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Recording import failed.')
    } finally {
      activeRequest.current = null
      setBusy(false)
    }
  }
  function changeBreakMode(next: boolean): void {
    if (recording) {
      const blocks = recording.cues.map((cue) => cue.lines.join('\n'))
      if (text === blocks.join(keepPages ? '\n\n' : '\n')) {
        setText(blocks.join(next ? '\n\n' : '\n'))
      }
    }
    setKeepPages(next)
  }
  function apply(): void {
    try {
      const prepared = structureWithReviewedPages(structure, pages)
      localStorage.setItem('songEditor.splitMarker', marker)
      if (validLines) localStorage.setItem('songEditor.preferredLines', lineInput)
      localStorage.setItem('songEditor.keepPages', String(keepPages))
      onApply(prepared, songName.trim() || title)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not apply lyrics.')
    }
  }
  return (
    <Dialog
      isOpen
      onClose={onClose}
      title="Prepare lyrics"
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || !pages.length} onClick={apply}>
            Apply reviewed slides
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-sm">
        <label>
          Song name{' '}
          <Input
            className="w-full bg-surface-2"
            value={songName}
            onChange={(e) => setSongName(e.target.value)}
          />
        </label>
        <details>
          <summary>Find lyrics by song name</summary>
          <label>
            Artist (optional){' '}
            <Input value={artist} onChange={(event) => setArtist(event.target.value)} />
          </label>
          <Button
            variant="secondary"
            disabled={busy || !songName.trim()}
            onClick={() => void search()}
          >
            Search LRCLIB
          </Button>
          <ul>
            {matches.map((match) => (
              <li key={match.id}>
                <Button variant="ghost" onClick={() => selectMatch(match)}>
                  {match.title} · {match.artist}
                  {match.album ? ' · ' + match.album : ''}
                </Button>
              </li>
            ))}
          </ul>
        </details>
        {onlineSource && <p>{onlineSource}</p>}
        <label>
          Recording source{' '}
          <Select
            value={method}
            onValueChange={(value) => setMethod(value as typeof method)}
            disabled={busy}
          >
            <SelectTrigger aria-label="Recording source">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="captions">Caption file or video with subtitles</SelectItem>
              <SelectItem value="audio">Audio or video without lyrics (English Whisper)</SelectItem>
              <SelectItem value="ocr">Video with on-screen lyrics (English)</SelectItem>
              <SelectItem value="youtube">YouTube captions</SelectItem>
              <SelectItem value="youtube-audio">
                YouTube audio transcript (English Whisper)
              </SelectItem>
              <SelectItem value="youtube-screen">YouTube on-screen lyrics (English)</SelectItem>
            </SelectContent>
          </Select>
        </label>
        {(method === 'ocr' || method === 'youtube-screen') && (
          <label>
            <Checkbox checked={brightText} onCheckedChange={(v) => setBrightText(v === true)} />{' '}
            Isolate bright lettering
          </label>
        )}
        {!remote && (
          <label>
            Direct HTTPS file link (optional){' '}
            <Input
              type="url"
              value={mediaUrl}
              onChange={(event) => setMediaUrl(event.target.value)}
            />
          </label>
        )}
        {remote && (
          <>
            <label>
              Video link <Input type="url" value={url} onChange={(e) => setUrl(e.target.value)} />
            </label>
            {method === 'youtube' && (
              <label>
                Caption language{' '}
                <Input value={language} onChange={(e) => setLanguage(e.target.value)} />
              </label>
            )}
          </>
        )}
        <Button
          variant="secondary"
          onClick={() => void load()}
          disabled={busy || (remote && !url.trim())}
        >
          {busy
            ? 'Reading recording…'
            : remote
              ? 'Read video'
              : mediaUrl.trim()
                ? 'Read linked file'
                : 'Choose file'}
        </Button>
        <label>
          Slide breaks{' '}
          <Select
            value={keepPages ? 'source' : 'rules'}
            disabled={busy}
            onValueChange={(value) => changeBreakMode(value === 'source')}
          >
            <SelectTrigger aria-label="Slide breaks">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="rules">Use preferred line count</SelectItem>
              <SelectItem value="source">Keep source pages</SelectItem>
            </SelectContent>
          </Select>
        </label>
        {!keepPages && (
          <label>
            Preferred lines per slide{' '}
            <Input
              type="number"
              min="1"
              step="1"
              value={lineInput}
              onChange={(event) => setLineInput(event.target.value)}
              aria-invalid={!validLines}
            />
          </label>
        )}
        <label>
          Split marker (optional, on its own line){' '}
          <Input value={marker} onChange={(e) => setMarker(e.target.value)} placeholder="xxx" />
        </label>
        {recording && (
          <details>
            <summary>
              {recording.source} · {recording.cues.length} timed cues
            </summary>
            <ol className="max-h-36 overflow-auto">
              {recording.cues.map((cue, i) => (
                <li key={i}>
                  {Math.floor(cue.startMs / 60000)}:
                  {String(Math.floor(cue.startMs / 1000) % 60).padStart(2, '0')} ·{' '}
                  {cue.lines.join(' / ')}
                </li>
              ))}
            </ol>
          </details>
        )}
        <label>
          Lyric draft{' '}
          <Textarea
            className="w-full bg-surface-2"
            rows={8}
            disabled={busy}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <div aria-live="polite">
          {pages.length} slides · {pages.filter((page) => page.length === 1).length} single-line
          slides
        </div>
        <ol aria-label="Slide preview" className="max-h-44 overflow-auto list-decimal pl-lg">
          {pages.map((page, i) => (
            <li key={i} className="whitespace-pre-wrap">
              {page.join('\n')}
            </li>
          ))}
        </ol>
        {error && <p role="alert">{error}</p>}
      </div>
    </Dialog>
  )
}
