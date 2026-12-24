import { usage } from '../../../../shared/libraryReview'
import { useStudio, copyStudio, exportStudio } from '../../studio'
import { buildSpeakerDisplay } from '../serviceReview/speakerDisplay'
import { useEffect, useMemo, useState } from 'react'
import { Button, Input, useToast } from '../ui'
import { SpeakerAudioStrip } from '../serviceReview/SpeakerAudioStrip'
import { useSettingsStore } from '../../stores/settingsStore'
import { listAllBounded, sequenceCursor } from '../../stores/loadServiceReviewRunData'
import { formatElapsedMs } from '../../../../shared/timeFormat'
import type { ServiceEvent } from '../../../../shared/serviceEvents'
import type { TranscribeRecordingProgress } from '../../../../shared/serviceRecording'
import type { SpeakerTurn } from '../../../../shared/speakerDiarization'
import type { ArchiveDetailData } from './useArchiveDetailData'

export function ReviewTranscript({
  data,
  runId,
  mayExport,
  onTranscriptReload
}: {
  data: ArchiveDetailData
  runId: string
  mayExport: boolean
  onTranscriptReload?: () => void | Promise<void>
}): React.JSX.Element {
  const [query, search] = useState('')
  const [turn, seek] = useState<SpeakerTurn | null>(null)
  const [term, setTerm] = useState('')
  const [events, setEvents] = useState<ServiceEvent[]>([])
  const [transcribeProgress, setTranscribeProgress] = useState<TranscribeRecordingProgress | null>(
    null
  )
  const [transcribing, setTranscribing] = useState(false)
  const { toast } = useToast()
  const markers = useSettingsStore((s) => s.reviewMarkers)
  const update = useSettingsStore((s) => s.updateSettings)
  const audio = data.speakerBundle
  const times = markers?.[runId] ?? []
  useEffect(() => {
    let stale = false
    if (!window.api?.serviceEvents?.list) return
    void listAllBounded<ServiceEvent>(async (afterSequence) => {
      const response = await window.api.serviceEvents.list(runId, { afterSequence, limit: 200 })
      if (!response.success) throw Error()
      return response.data ?? []
    }, sequenceCursor)
      .then((rows) => {
        if (!stale) setEvents(rows)
      })
      .catch(() => {
        if (!stale) toast('Could not load the service log.', 'warning')
      })
    return () => {
      stale = true
    }
  }, [runId, toast])
  useEffect(() => {
    const subscribe = window.api?.recording?.onTranscribeProgress
    if (!subscribe) return
    return subscribe((progress) => {
      if (progress.serviceRunId !== runId) return
      setTranscribeProgress(progress)
      if (
        progress.phase === 'done' ||
        progress.phase === 'cancelled' ||
        progress.phase === 'error'
      ) {
        setTranscribing(false)
      }
    })
  }, [runId])
  const startTranscribe = async (): Promise<void> => {
    if (!window.api?.recording?.transcribe || transcribing) return
    setTranscribing(true)
    setTranscribeProgress({
      serviceRunId: runId,
      phase: 'decoding',
      completed: 0,
      total: 1,
      message: 'Starting local transcription…'
    })
    try {
      const res = await window.api.recording.transcribe(runId)
      if (!res.success) {
        toast(res.error?.message ?? 'Could not transcribe recording.', 'warning')
        setTranscribing(false)
        return
      }
      if (res.data?.cancelled) {
        toast('Transcription cancelled.', 'info')
      } else if ((res.data?.segmentCount ?? 0) === 0) {
        toast('No speech detected in this recording.', 'info')
      } else {
        toast(`Transcribed ${res.data?.segmentCount ?? 0} phrases. Reloading…`, 'info')
        await onTranscriptReload?.()
      }
    } catch {
      toast('Could not transcribe recording.', 'warning')
    } finally {
      setTranscribing(false)
    }
  }
  const log = events.flatMap((event) => {
    const p = event.payload
    if (
      event.eventType !== 'AGENDA_ITEM_DISPLAYED' ||
      !('itemType' in p) ||
      !['song', 'scripture'].includes(p.itemType)
    )
      return []
    const origin =
      p.triggerSource === 'live_suggestion'
        ? 'Transcript'
        : p.triggerSource === 'planned_agenda'
          ? 'Plan'
          : p.triggerSource === 'manual_search'
            ? 'Manual'
            : event.source === 'OPERATOR'
              ? 'Manual'
              : 'Service'
    return [{ id: event.id, at: event.startMs, title: p.title || p.itemType, origin }]
  })
  const rows = usage(events)
  const skipped = (data.alignmentPairs ?? []).filter((pair) => pair.observation === 'SKIPPED')
  async function report(): Promise<void> {
    try {
      const fresh = await window.api.serviceArchive.getService(runId)
      if (!fresh.data?.summary.mayExport) throw Error()
      const dest = await window.api.fs.selectSavePath({
        title: 'Save local usage report',
        defaultPath: 'service-usage.json',
        filters: [{ name: 'JSON', extensions: ['json'] }]
      })
      if (!dest.data) return
      const result = await window.api.fs.writeFile(
        dest.data,
        JSON.stringify(
          {
            runId,
            service: fresh.data.summary.title,
            displayed: rows,
            skippedPlanItems: skipped.map((pair) => pair.plannedItemId)
          },
          null,
          2
        )
      )
      if (!result.success) throw Error()
      toast('Saved local usage report.', 'success')
    } catch {
      toast('Usage export unavailable. Check archive permissions and destination.', 'warning')
    }
  }
  const transcript = data.transcriptSegments
  const speakers = useMemo(() => buildSpeakerDisplay(audio), [audio])
  const clips = transcript.filter((s) => times.includes(s.id))
  const studio = useStudio()
  function session(): import('../../../../shared/studio').StudioSession {
    const lines = transcript.map(({ id, startServiceUs, endServiceUs, text }) => ({
      id,
      startServiceUs,
      endServiceUs,
      text
    }))
    return {
      version: 1,
      deck: null,
      service: {
        runId,
        transcript: lines,
        clips: lines.filter((s) => times.includes(s.id)),
        audio: audio
          ? {
              recordingOriginUs: audio.recordingOriginUs,
              recordingSampleRate: audio.recordingSampleRate,
              clockMappingSegments: audio.clockMappingSegments,
              playbackUri: audio.playbackUri,
              turns: audio.turns
            }
          : null
      }
    }
  }
  function save(guide: boolean): void {
    const chapters = [
      ...log,
      ...clips.map((s) => ({ at: (s.startServiceUs ?? 0) / 1000, title: s.text }))
    ].sort((a, b) => a.at - b.at)
    const text = guide
      ? [
          ...log.map((e) => e.title),
          ...clips.map((s) => s.text),
          'What stood out?',
          'How can we put this into practice?'
        ].join('\n\n')
      : chapters.map((e) => formatElapsedMs(e.at, { padMinutes: true }) + ' ' + e.title).join('\n')
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    const a = document.createElement('a')
    a.href = url
    a.download = guide ? 'study-guide.txt' : 'chapters.txt'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <div className="grid gap-3 @[640px]:grid-cols-[3fr_2fr]">
      <section className="min-w-0">
        <Input
          aria-label="Find in transcript"
          placeholder="Find in transcript"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <SpeakerAudioStrip
          playbackUri={audio?.playbackUri ?? null}
          selectedTurn={turn}
          recordingOriginUs={audio?.recordingOriginUs}
          recordingSampleRate={audio?.recordingSampleRate}
          clockMappingSegments={audio?.clockMappingSegments}
        />
        <div className="min-w-0 [overflow-wrap:anywhere]">
          {!transcript.length && (
            <div className="flex flex-col gap-2 py-2 text-xs text-text-secondary">
              <p>No retained transcript.</p>
              {audio?.playbackUri && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="xs"
                    variant="secondary"
                    disabled={transcribing}
                    data-testid="transcribe-recording-button"
                    onClick={() => void startTranscribe()}
                  >
                    {transcribing ? 'Transcribing…' : 'Transcribe Recording'}
                  </Button>
                  {transcribing && (
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => void window.api?.recording?.cancelTranscribe?.(runId)}
                    >
                      Cancel
                    </Button>
                  )}
                  {transcribeProgress?.message && (
                    <span className="text-[11px] text-text-muted">
                      {transcribeProgress.message}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
          {transcript
            .filter((s) => s.text.toLowerCase().includes(query.toLowerCase()))
            .map((s) => {
              const parts = speakers.bySegment.get(s.id)
              const marked = times.includes(s.id)
              return (
                <div key={s.id} className="border-b border-border-subtle py-1 text-xs">
                  {mayExport && (
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() =>
                        void copyStudio({
                          kind: 'quote',
                          line: {
                            id: s.id,
                            text: s.text,
                            startServiceUs: s.startServiceUs,
                            endServiceUs: s.endServiceUs
                          }
                        }).catch(() => toast('Copy failed', 'warning'))
                      }
                    >
                      Copy quote
                    </Button>
                  )}
                  {parts ? (
                    parts.map(({ turn: part, label }) => (
                      <Button
                        key={part.id}
                        size="xs"
                        variant="ghost"
                        disabled={!audio?.playbackUri}
                        onClick={() => seek(part)}
                      >
                        {formatElapsedMs((part.startServiceUs ?? s.startServiceUs ?? 0) / 1000)}{' '}
                        {label}
                      </Button>
                    ))
                  ) : (
                    <span>{formatElapsedMs((s.startServiceUs ?? 0) / 1000)} Speaker</span>
                  )}
                  <Button
                    size="xs"
                    variant="ghost"
                    aria-pressed={marked}
                    onClick={() =>
                      void update({
                        reviewMarkers: {
                          ...markers,
                          [runId]: marked ? times.filter((id) => id !== s.id) : [...times, s.id]
                        }
                      })
                    }
                  >
                    {marked ? 'Remove highlight' : 'Highlight'}
                  </Button>
                  <p
                    className="select-text break-words"
                    onClick={() => {
                      if (parts?.[0]) seek(parts[0].turn)
                    }}
                  >
                    {s.text}
                  </p>
                </div>
              )
            })}
        </div>
        <form
          className="flex"
          onSubmit={(e) => {
            e.preventDefault()
            if (!term.trim()) return
            const words = useSettingsStore.getState().reviewVocabulary ?? []
            void update({ reviewVocabulary: [...new Set([term.trim(), ...words])].slice(0, 40) })
            setTerm('')
            toast('Added to transcription vocabulary.', 'success')
          }}
        >
          <Input
            value={term}
            maxLength={70}
            onChange={(e) => setTerm(e.target.value)}
            aria-label="Correct spelling"
            placeholder="Correct spelling"
          />
          <Button type="submit" size="xs">
            Add term
          </Button>
        </form>
      </section>
      <section className="min-w-0 text-xs">
        <h3>Service log</h3>
        {rows.length > 0 && (
          <details className="my-sm">
            <summary className="cursor-pointer">Live usage · {rows.length} items</summary>
            <p>
              Counts recorded Agenda displays, including repeats. Review rehearsal runs separately.
              Nothing is submitted to a provider.
            </p>
            {rows.map((row) => (
              <p key={row.itemId}>
                {row.title} · {row.starts}× · {formatElapsedMs(row.firstMs)}
              </p>
            ))}
            {skipped.length > 0 && <p>{skipped.length} planned items marked skipped</p>}
            {events.length >= 10000 ? (
              <p>Large log. Showing the first 10,000 events only.</p>
            ) : (
              mayExport && (
                <Button size="xs" onClick={() => void report()}>
                  Save usage report
                </Button>
              )
            )}
          </details>
        )}
        {mayExport && (
          <div className="flex flex-wrap">
            <Button size="xs" onClick={() => exportStudio(session())}>
              Export Studio session
            </Button>
            {studio && (
              <Button
                size="xs"
                onClick={() =>
                  void window.api.studio
                    ?.open(session())
                    .catch(() => toast('Could not open Studio', 'warning'))
                }
              >
                Create Highlights
              </Button>
            )}
            <Button size="xs" disabled={!log.length && !clips.length} onClick={() => save(false)}>
              YouTube chapters
            </Button>
            <Button size="xs" onClick={() => save(true)}>
              Study guide
            </Button>
          </div>
        )}
        <ol className="min-w-0 [overflow-wrap:anywhere]">
          {log.map((e) => (
            <li key={e.id} className="border-b border-border-subtle py-2">
              {formatElapsedMs(e.at)} · {e.title}{' '}
              <span className="rounded bg-background-secondary p-1">{e.origin}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}
