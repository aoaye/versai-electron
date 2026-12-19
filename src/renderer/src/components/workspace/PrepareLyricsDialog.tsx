import { LyricReviewTools } from './LyricReviewTools'
import { toLocalFileUrl } from '../../../../shared/utils'
import type { VocalNote } from '../../../../shared/songModel/lyricReview'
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
  const [original, setOriginal] = useState(structure.lyricReview?.original ?? initialText)
  const [reference, setReference] = useState(structure.lyricReview?.reference ?? '')
  const [notes, setNotes] = useState<VocalNote[]>(structure.lyricReview?.notes ?? [])
  const reviewStarted = useRef(0)
  useEffect(() => {
    reviewStarted.current = performance.now()
  }, [])
  const audio = useRef<HTMLAudioElement>(null)
  const textarea = useRef<HTMLTextAreaElement>(null)
  function editBreak(join: boolean): void {
    if (!original && text) setOriginal(text)
    const cursor = textarea.current?.selectionStart ?? 0
    if (join) {
      const next = text.indexOf('\n', cursor)
      if (next >= 0) setText(text.slice(0, next).trimEnd() + ' ' + text.slice(next + 1).trimStart())
    } else {
      let boundary = cursor
      while (boundary < text.length && !/\s/.test(text[boundary])) boundary++
      if (boundary > 0 && boundary < text.length)
        setText(text.slice(0, boundary).trimEnd() + '\n' + text.slice(boundary).trimStart())
    }
    textarea.current?.focus()
  }
  async function webSearch(): Promise<void> {
    setOperation('lookup')
    setError('')
    try {
      const result = await window.api.searchLyricWeb(songName, artist)
      if (!result) return
      setReference(result.text)
      setOnlineSource(result.page)
      if (!text.trim()) {
        setText(result.text)
        setOriginal(result.text)
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Web search failed.')
    } finally {
      setOperation(null)
    }
  }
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
      const id = activeRequest.current
      activeRequest.current = null
      if (id) window.api.cancelRecordingLyrics(id)
    },
    []
  )
  const [method, setMethod] = useState<
    'captions' | 'ocr' | 'audio' | 'youtube' | 'youtube-screen' | 'youtube-audio'
  >('captions')
  const remote = method === 'youtube' || method === 'youtube-screen' || method === 'youtube-audio'
  const [mediaUrl, setMediaUrl] = useState('')
  const [url, setUrl] = useState('')
  const [region, setRegion] = useState<'full' | 'center' | 'lower'>('full')
  const [brightText, setBrightText] = useState(true)
  const [artist, setArtist] = useState('')
  const [matches, setMatches] = useState<LyricSearchMatch[]>([])
  const [onlineSource, setOnlineSource] = useState(structure.lyricReview?.attribution ?? '')
  const [captionTrack, setCaptionTrack] = useState('1')
  const [language, setLanguage] = useState('en')
  const [operation, setOperation] = useState<'reading' | 'lookup' | null>(null)
  const busy = operation !== null
  const [recording, setRecording] = useState<RecordingLyrics | null>(
    structure.lyricReview?.recording ?? null
  )
  const [error, setError] = useState('')
  const pages = useMemo(
    () =>
      validLines || keepPages
        ? previewLyricPages(
            text,
            marker,
            keepPages,
            keepPages ? 1 : preferredLines,
            !initialText.trim()
          )
        : [],
    [text, marker, keepPages, preferredLines, validLines, initialText]
  )
  async function search(): Promise<void> {
    setOperation('lookup')
    setError('')
    setMatches([])
    try {
      const results = await window.api.searchOnlineLyrics(songName, artist)
      setMatches(results)
      if (!results.length) setError('No matching lyrics found. Try a different title or artist.')
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Online lookup failed.')
    } finally {
      setOperation(null)
    }
  }
  function selectMatch(match: LyricSearchMatch): void {
    if (text.trim() && !window.confirm('Replace this draft with the selected lyrics?')) return
    setText(match.text)
    setSongName(match.title)
    setRecording(null)
    setOriginal(match.text)
    setReference(match.text)
    setNotes([])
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
    setOperation('reading')
    setError('')
    const id = newSongModelId()
    activeRequest.current = id
    try {
      const result = await window.api.recordingLyrics(
        remote
          ? { id, method, url, language, brightText, region }
          : {
              id,
              method,
              brightText,
              region,
              mediaUrl: mediaUrl.trim(),
              captionTrack: Number(captionTrack)
            }
      )
      if (activeRequest.current !== id) return
      if (!result) return
      if (!result.cues.some((cue) => cue.lines.some((line) => line.trim()))) {
        setError('No lyrics found. Try a different caption track, on-screen lyrics or audio.')
        return
      }
      setOnlineSource('')
      setReference('')
      setRecording(result)
      setOriginal(result.cues.map((c) => c.lines.join('\n')).join('\n\n'))
      setNotes([])
      const separator = keepPages ? '\n\n' : '\n'
      setText(result.cues.map((cue) => cue.lines.join('\n')).join(separator))
    } catch (err) {
      if (activeRequest.current === id)
        setError(err instanceof Error ? err.message : 'Recording import failed.')
    } finally {
      if (activeRequest.current === id) {
        activeRequest.current = null
        setOperation(null)
      }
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
  function apply(finishedAt: number): void {
    try {
      const prepared = structureWithReviewedPages(structure, pages, true, { text, marker })
      prepared.lyricReview = {
        original: original || text,
        lastReviewDurationMs: Math.round(finishedAt - reviewStarted.current),
        recording: recording ?? undefined,
        reference,
        attribution: onlineSource,
        notes
      }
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
          {error && (
            <p role="alert" className="text-xs text-status-danger flex-1">
              {error}
            </p>
          )}
          {operation === 'reading' && (
            <Button
              onClick={() => {
                const id = activeRequest.current
                if (!id) return
                activeRequest.current = null
                setOperation(null)
                window.api.cancelRecordingLyrics(id)
              }}
            >
              Stop reading
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || !pages.length} onClick={(event) => apply(event.timeStamp)}>
            Apply reviewed slides
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-sm">
        <p className="text-xs text-text-secondary">
          Find lyrics by title or read a recording. Review the draft and slide breaks before
          applying them to the editor.
        </p>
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
          <Button
            variant="secondary"
            disabled={busy || !songName.trim()}
            onClick={() => void webSearch()}
          >
            Search the web
          </Button>
          <p>
            Search by title with or without a recording. On the source page, select the lyrics and
            right-click to use them.
          </p>
          <ul>
            {matches.map((match) => (
              <li key={match.id}>
                <Button variant="ghost" onClick={() => selectMatch(match)}>
                  {match.title} · {match.artist}
                  {match.album ? ' · ' + match.album : ''}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setReference(match.text)
                    setOnlineSource(
                      'LRCLIB · ' + match.title + ' · ' + match.artist + ' · record ' + match.id
                    )
                    setMatches([])
                  }}
                >
                  Use as reference
                </Button>
              </li>
            ))}
          </ul>
        </details>
        {onlineSource && <p>{onlineSource}</p>}
        <fieldset disabled={busy} className="flex flex-col gap-xs min-w-0">
          <legend className="text-sm font-semibold">Import from audio or video</legend>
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
                <SelectItem value="audio">
                  Audio or video without lyrics (English Whisper)
                </SelectItem>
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
          {(method === 'ocr' || method === 'youtube-screen') && (
            <Select value={region} onValueChange={(v) => setRegion(v as typeof region)}>
              <SelectTrigger aria-label="Lyric screen area">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="full">Full frame</SelectItem>
                <SelectItem value="center">Center lyrics</SelectItem>
                <SelectItem value="lower">Lower-third lyrics</SelectItem>
              </SelectContent>
            </Select>
          )}
          {method === 'captions' && (
            <label>
              Embedded caption track (video){' '}
              <Input
                type="number"
                min="1"
                step="1"
                value={captionTrack}
                onChange={(e) => setCaptionTrack(e.target.value)}
              />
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
            {operation === 'reading'
              ? 'Reading recording…'
              : remote
                ? 'Read video'
                : mediaUrl.trim()
                  ? 'Read linked file'
                  : 'Choose file'}
          </Button>
        </fieldset>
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
        {recording?.playbackPath && (
          <audio
            ref={audio}
            controls
            preload="metadata"
            src={toLocalFileUrl(recording.playbackPath)}
          />
        )}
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
                  {cue.words !== undefined && (
                    <small>
                      {' '}
                      · {cue.words.length}/{cue.lines.join(' ').trim().split(/\s+/).length} words
                      with timing evidence · {cue.pausesMs?.length ?? 0} quiet intervals
                    </small>
                  )}
                  {recording.playbackPath && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        if (audio.current) {
                          audio.current.currentTime = cue.startMs / 1000
                          void audio.current
                            .play()
                            .catch(() => setError('The source recording is unavailable.'))
                        }
                      }}
                    >
                      Play here
                    </Button>
                  )}
                  {(recording.youtubeId || recording.mediaUrl) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        void window.api
                          .openLyricVideo(
                            (recording.youtubeId || recording.mediaUrl)!,
                            Math.floor(cue.startMs / 1000)
                          )
                          .catch(() => setError('Could not open the recording.'))
                      }
                    >
                      Watch here
                    </Button>
                  )}
                </li>
              ))}
            </ol>
          </details>
        )}
        <label>
          Lyric draft{' '}
          <Textarea
            ref={textarea}
            className="w-full bg-surface-2"
            rows={8}
            disabled={busy}
            value={text}
            onPaste={(e) => {
              if (!original && !text) setOriginal(e.clipboardData.getData('text/plain'))
            }}
            onChange={(e) => {
              setText(e.target.value)
            }}
          />
        </label>
        <div className="flex gap-xs">
          <Button variant="secondary" size="sm" onClick={() => editBreak(false)}>
            Split at cursor
          </Button>
          <Button variant="secondary" size="sm" onClick={() => editBreak(true)}>
            Join next line
          </Button>
        </div>
        {structure.lyricReview?.lastReviewDurationMs !== undefined && (
          <p>
            Previous review session ·{' '}
            {Math.round(structure.lyricReview.lastReviewDurationMs / 1000)} s
          </p>
        )}
        {original && (
          <details>
            <summary>Original lyrics</summary>
            <pre className="whitespace-pre-wrap">{original}</pre>
          </details>
        )}
        <LyricReviewTools
          text={text}
          reference={reference}
          marker={marker}
          recording={recording}
          notes={notes}
          onChange={(draft) => {
            if (!original) setOriginal(text)
            setText(draft)
          }}
          onNote={(note) => setNotes((items) => [...items, note])}
          onReference={setReference}
          busy={busy}
        />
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
      </div>
    </Dialog>
  )
}
