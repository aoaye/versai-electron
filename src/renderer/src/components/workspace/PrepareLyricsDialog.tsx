import {
  classifyRecordingLink,
  ocrSetup,
  type RecordingTools
} from '../../../../shared/recordingLink'
import { compareCues } from '../../../../shared/songModel/lyricDiscovery'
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
      setTab('Review')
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
  const [songName, setSongName] = useState(title === 'Untitled Song' ? '' : title)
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
  const [method, setMethod] = useState<'auto' | 'audio' | 'captions' | 'ocr'>('auto')
  const [mediaUrl, setMediaUrl] = useState('')
  const [tab, setTab] = useState<'Search' | 'Recording' | 'Paste lyrics' | 'Review'>(
    initialText ? 'Review' : 'Search'
  )
  const [tools, setTools] = useState<RecordingTools | null>()
  const [probe, setProbe] = useState(0)
  useEffect(() => {
    if (tab !== 'Recording') return
    let current = true
    const request = window.api.recordingTools?.() ?? Promise.resolve(null)
    void request.then(
      (value) => {
        if (current) setTools(value)
      },
      () => {
        if (current) setTools(null)
      }
    )
    return () => {
      current = false
    }
  }, [probe, tab])
  const link = mediaUrl.trim() ? classifyRecordingLink(mediaUrl.trim()) : null
  const youtube = link === 'youtube'
  const linkProblem =
    link === 'invalid'
      ? 'Enter an HTTPS YouTube video link or a direct link ending in a media or caption file extension.'
      : youtube && tools?.youtube === false
        ? 'YouTube needs yt-dlp. Install it below to enable YouTube links immediately, or choose a local file.'
        : ''
  const [installingYtDlp, setInstallingYtDlp] = useState(false)
  const [ytDlpError, setYtDlpError] = useState('')
  const handleInstallYtDlp = async (): Promise<void> => {
    setInstallingYtDlp(true)
    setYtDlpError('')
    try {
      await window.api?.installYtDlp?.()
      setTools(undefined)
      setProbe((p) => p + 1)
    } catch (err) {
      setYtDlpError(err instanceof Error ? err.message : 'Could not install yt-dlp.')
    } finally {
      setInstallingYtDlp(false)
    }
  }
  const handleRemoveYtDlp = async (): Promise<void> => {
    setInstallingYtDlp(true)
    setYtDlpError('')
    try {
      await window.api?.removeYtDlp?.()
      setTools(undefined)
      setProbe((p) => p + 1)
    } catch (err) {
      setYtDlpError(err instanceof Error ? err.message : 'Could not remove yt-dlp.')
    } finally {
      setInstallingYtDlp(false)
    }
  }
  const body = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (body.current?.parentElement) body.current.parentElement.scrollTop = 0
  }, [tab])
  const [region, setRegion] = useState<'full' | 'center' | 'lower'>('full')
  const [brightText, setBrightText] = useState(true)
  const [artist, setArtist] = useState('')
  const [warnings, setWarnings] = useState<string[]>([])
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
    setWarnings([])
    setMatches([])
    try {
      const results = await window.api.searchOnlineLyrics(
        songName,
        artist,
        (original || text).slice(0, 2000)
      )
      setMatches(results.matches)
      setWarnings(results.warnings)
      if (!results.matches.length && !results.warnings.length)
        setError('No matching lyrics found. Try a different title or artist.')
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Online lookup failed.')
    } finally {
      setOperation(null)
    }
  }
  const comparisons = useMemo(
    () => compareCues(recording?.cues ?? [], reference),
    [recording, reference]
  )
  function attribution(match: LyricSearchMatch): string {
    return [
      match.source || 'LRCLIB',
      match.title,
      match.artist,
      match.url || (!match.source ? 'https://lrclib.net/api/get/' + match.id : '')
    ]
      .filter(Boolean)
      .join(' · ')
  }
  function selectMatch(match: LyricSearchMatch): void {
    if (text.trim() && !window.confirm('Replace this draft with the selected lyrics?')) return
    setText(match.text)
    setSongName(match.title)
    setRecording(null)
    setOriginal(match.text)
    setReference(match.text)
    setNotes([])
    setWarnings([])
    setMatches([])
    setOnlineSource(attribution(match))
    setTab('Review')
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
      const result = await window.api.recordingLyrics({
        id,
        method,
        language,
        brightText,
        region,
        mediaUrl: mediaUrl.trim(),
        captionTrack: Number(captionTrack)
      })
      if (activeRequest.current !== id) return
      if (!result) return
      if (!result.cues.some((cue) => cue.lines.some((line) => line.trim()))) {
        setError('No lyrics found. Try a different caption track, on-screen lyrics or audio.')
        return
      }
      setTab('Review')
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
      title="Import lyrics"
      size="xl"
      contentProps={{ className: 'w-[94vw]' }}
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
          {tab === 'Review' ? (
            <Button disabled={busy || !pages.length} onClick={(event) => apply(event.timeStamp)}>
              Apply reviewed slides
            </Button>
          ) : (
            <Button disabled={busy || !pages.length} onClick={() => setTab('Review')}>
              Review slides
            </Button>
          )}
        </>
      }
    >
      <div
        ref={body}
        className="flex flex-col gap-5 [overflow-wrap:anywhere] [&_label]:grid [&_label]:gap-1 [&_summary]:cursor-pointer [&_summary]:font-semibold [&_details[open]>summary]:mb-3"
      >
        <nav aria-label="Lyrics source" className="flex flex-wrap gap-2">
          {(['Search', 'Recording', 'Paste lyrics', 'Review'] as const).map((item) => (
            <Button
              key={item}
              size="sm"
              disabled={busy || (item === 'Review' && !text.trim() && tab !== 'Review')}
              aria-pressed={tab === item}
              variant={tab === item ? 'primary' : 'ghost'}
              onClick={() => {
                setTab(item)
                setError('')
              }}
            >
              {item}
            </Button>
          ))}
        </nav>
        <div className="grid gap-4 sm:grid-cols-2">
          <label>
            Song name
            <Input
              disabled={busy}
              placeholder="Enter a title"
              value={songName}
              onChange={(e) => {
                setWarnings([])
                setMatches([])
                setSongName(e.target.value)
              }}
            />
          </label>
          {tab === 'Search' && (
            <label>
              Artist (optional)
              <Input
                disabled={busy}
                value={artist}
                onChange={(e) => {
                  setWarnings([])
                  setMatches([])
                  setArtist(e.target.value)
                }}
              />
            </label>
          )}
        </div>
        {tab === 'Search' && (
          <>
            <div className="flex gap-2 flex-wrap">
              <Button disabled={busy || !songName.trim()} onClick={() => void search()}>
                {busy ? 'Searching…' : 'Find lyrics'}
              </Button>
              <Button
                variant="secondary"
                disabled={busy || !songName.trim()}
                onClick={() => void webSearch()}
              >
                Browse manually
              </Button>
            </div>
            <p className="text-sm text-text-secondary">
              Search your library, LRCLIB and English Wikisource. Only the title and artist are
              shared online. Draft comparison runs locally. To pick text yourself, browse manually
              and right-click a selection.
            </p>
            {warnings.length > 0 && <p role="status">{warnings.join(' ')}</p>}
            {matches.length > 0 && (
              <ul className="grid gap-3">
                {matches.map((match) => (
                  <li key={match.id} className="rounded border border-border-subtle p-3 grid gap-2">
                    <details>
                      <summary>
                        {[match.title, match.artist, match.album, match.source || 'LRCLIB']
                          .filter(Boolean)
                          .join(' · ')}
                      </summary>
                      <p className="whitespace-pre-wrap">{match.text}</p>
                    </details>
                    <p className="text-sm text-text-secondary">{match.text.slice(0, 120)}</p>
                    <div className="flex gap-2 flex-wrap">
                      <Button size="sm" onClick={() => selectMatch(match)}>
                        Use lyrics
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setReference(match.text)
                          setOnlineSource(attribution(match))
                          setTab(text.trim() ? 'Review' : 'Recording')
                        }}
                      >
                        Use as reference
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        {onlineSource && <p className="text-xs text-text-secondary">{onlineSource}</p>}
        {tab === 'Recording' && (
          <fieldset disabled={busy} className="grid gap-4 min-w-0">
            <label>
              Recording link (optional)
              <Input
                type="url"
                placeholder="YouTube or direct HTTPS media link"
                value={mediaUrl}
                onChange={(e) => setMediaUrl(e.target.value)}
              />
            </label>
            <p className="text-sm text-text-secondary">
              Choose audio, video, SRT or VTT. Direct links must point to a supported file up to 64
              MiB. Audio transcription is limited to ten minutes. Check sung words against a
              reference.
            </p>
            <div className="flex gap-2 flex-wrap">
              <Button disabled={busy || !!linkProblem} onClick={() => void load()}>
                {busy ? 'Reading recording…' : mediaUrl.trim() ? 'Read link' : 'Choose file'}
              </Button>
            </div>
            {linkProblem && <p role="status">{linkProblem}</p>}
            {youtube && tools?.youtube === false && window.api?.installYtDlp && (
              <div className="flex flex-col gap-1">
                <Button
                  variant="primary"
                  className="justify-self-start"
                  disabled={installingYtDlp || busy}
                  onClick={() => void handleInstallYtDlp()}
                >
                  {installingYtDlp ? 'Installing yt-dlp…' : 'Install yt-dlp'}
                </Button>
                {ytDlpError && <p role="alert">{ytDlpError}</p>}
              </div>
            )}
            {youtube && tools?.youtubeSource === 'managed' && (
              <div className="flex items-center gap-2 flex-wrap">
                {window.api?.installYtDlp && (
                  <Button
                    variant="secondary"
                    disabled={installingYtDlp || busy}
                    onClick={() => void handleInstallYtDlp()}
                  >
                    {installingYtDlp ? 'Updating yt-dlp…' : 'Update yt-dlp'}
                  </Button>
                )}
                {window.api?.removeYtDlp && (
                  <Button
                    variant="ghost"
                    disabled={installingYtDlp || busy}
                    onClick={() => void handleRemoveYtDlp()}
                  >
                    Remove yt-dlp
                  </Button>
                )}
                {ytDlpError && <p role="alert">{ytDlpError}</p>}
              </div>
            )}
            {tools === undefined ? (
              <p role="status">Checking recording tools…</p>
            ) : tools === null ? (
              <p role="status">Could not check recording tools. You can still try importing.</p>
            ) : (
              !tools.ocr && <p role="status">{ocrSetup(tools.ocrStatus)}</p>
            )}
            {tools !== undefined &&
              (!tools || !tools.ocr || !tools.ffmpeg || (youtube && !tools.youtube)) && (
                <Button
                  variant="secondary"
                  className="justify-self-start"
                  onClick={() => {
                    setTools(undefined)
                    setProbe((p) => p + 1)
                  }}
                >
                  Check tools again
                </Button>
              )}
            {reference && <p role="status">Reference retained for comparison.</p>}
            <details>
              <summary>Extraction options · {method === 'auto' ? 'Automatic' : method}</summary>
              <div className="grid grid-cols-2 gap-4">
                <label>
                  Extraction method
                  <Select
                    value={method}
                    onValueChange={(v) => setMethod(v as typeof method)}
                    disabled={busy}
                  >
                    <SelectTrigger aria-label="Extraction method">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="auto">Automatic</SelectItem>
                      <SelectItem value="captions">Captions</SelectItem>
                      <SelectItem value="ocr">On-screen text (English)</SelectItem>
                      <SelectItem value="audio">Audio (English)</SelectItem>
                    </SelectContent>
                  </Select>
                </label>
                {youtube && (method === 'auto' || method === 'captions') && (
                  <label>
                    Caption language
                    <Input value={language} onChange={(e) => setLanguage(e.target.value)} />
                  </label>
                )}
                {(method === 'ocr' || method === 'auto') && (
                  <label>
                    <Checkbox
                      checked={brightText}
                      onCheckedChange={(v) => setBrightText(v === true)}
                    />{' '}
                    Isolate bright lettering
                  </label>
                )}
                {(method === 'ocr' || method === 'auto') && (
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
                {!youtube && (method === 'auto' || method === 'captions') && (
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
              </div>
            </details>
            <p className="text-sm text-text-secondary">
              Automatic tries captions, then visible lyrics, then English audio. Select a method to
              override.
            </p>
            {tools && !tools.ffmpeg && (
              <p role="status">
                Install FFmpeg to import audio or video. Caption files still work.
              </p>
            )}
          </fieldset>
        )}
        {(tab === 'Paste lyrics' || tab === 'Review') && (
          <div
            className={
              tab === 'Review'
                ? 'grid gap-5 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]'
                : 'grid gap-4'
            }
          >
            <section className="grid min-w-0 gap-4 content-start">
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
              {tab === 'Review' && (
                <>
                  {comparisons.length > 0 && (
                    <details>
                      <summary>{comparisons.length} possible wording differences</summary>
                      {comparisons.map((row, i) => (
                        <p key={i}>
                          {Math.floor(row.time / 1000)}s · {row.heard} → {row.candidate}
                        </p>
                      ))}
                    </details>
                  )}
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
                      <ol className="space-y-2">
                        {recording.cues.map((cue, i) => (
                          <li key={i}>
                            {Math.floor(cue.startMs / 60000)}:
                            {String(Math.floor(cue.startMs / 1000) % 60).padStart(2, '0')} ·{' '}
                            {cue.lines.join(' / ')}
                            {cue.words !== undefined && (
                              <small>
                                {' '}
                                · {cue.words.length}/
                                {cue.lines.join(' ').trim().split(/\s+/).length} words with timing
                                evidence · {cue.pausesMs?.length ?? 0} quiet intervals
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
                </>
              )}
            </section>
            {tab === 'Review' && (
              <aside className="grid gap-4 min-w-0 content-start">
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
                  <Input
                    value={marker}
                    onChange={(e) => setMarker(e.target.value)}
                    placeholder="xxx"
                  />
                </label>
                <div aria-live="polite">
                  {pages.length} slides · {pages.filter((page) => page.length === 1).length}{' '}
                  single-line slides
                </div>
                <ol aria-label="Slide preview" className="grid gap-2 list-decimal pl-lg">
                  {pages.map((page, i) => (
                    <li key={i} className="whitespace-pre-wrap">
                      {page.join('\n')}
                    </li>
                  ))}
                </ol>
              </aside>
            )}
          </div>
        )}{' '}
      </div>
    </Dialog>
  )
}
