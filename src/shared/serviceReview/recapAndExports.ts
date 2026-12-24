import { usage } from '../libraryReview'
import type { ServiceEvent } from '../serviceEvents'
import type { TranscriptSegment } from '../serviceTranscript'
import { formatElapsedMs } from '../timeFormat'
import type { LiveLogEntry } from './liveLog'
import { formatScriptureList } from './liveLog'

export function csvEscape(value: string | number): string {
  // Imported titles may be interpreted as formulas when opened in a spreadsheet.
  const text = String(value)
  const str = typeof value === 'string' && /^\s*[=+@＝＋－＠-]/u.test(text) ? "'" + text : text
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

/**
 * Plain-text, WhatsApp/Slack-ready post-service recap (VRS-423).
 */
export function formatServiceRecap(input: {
  title: string
  dateLabel?: string | null
  series?: string | null
  serviceType?: string | null
  summaryText?: string | null
  liveLog: readonly LiveLogEntry[]
  highlightedQuotes?: readonly string[]
}): string {
  const lines: string[] = []
  lines.push(input.title.trim() || 'Untitled Service')
  const meta = [input.dateLabel, input.series, input.serviceType]
    .map((v) => v?.trim())
    .filter((v): v is string => Boolean(v))
  if (meta.length > 0) lines.push(meta.join(' · '))

  if (input.summaryText?.trim()) {
    lines.push('')
    lines.push('Summary')
    lines.push(input.summaryText.trim())
  }

  const scriptures = formatScriptureList(input.liveLog.filter((e) => e.status === 'displayed'))
  if (scriptures) {
    lines.push('')
    lines.push('Scriptures')
    for (const s of scriptures.split('\n')) lines.push(`• ${s}`)
  }

  const songs = input.liveLog.filter((e) => e.status === 'displayed' && e.contentType === 'songs')
  if (songs.length > 0) {
    const seen = new Set<string>()
    const songTitles: string[] = []
    for (const song of songs) {
      const k = song.title.trim().toLowerCase()
      if (!seen.has(k)) {
        seen.add(k)
        songTitles.push(song.title.trim())
      }
    }
    if (songTitles.length > 0) {
      lines.push('')
      lines.push('Songs')
      for (const s of songTitles) lines.push(`• ${s}`)
    }
  }

  const quotes = (input.highlightedQuotes ?? []).map((q) => q.trim()).filter(Boolean)
  if (quotes.length > 0) {
    lines.push('')
    lines.push('Highlights')
    for (const q of quotes) lines.push(`> ${q}`)
  }

  return lines.join('\n')
}

/**
 * CCLI-ready song usage report CSV built on top of `libraryReview.usage`.
 */
export function formatSongReportCsv(events: ServiceEvent[]): string {
  const rows = usage(events).filter((r) => r.type.toLowerCase() === 'song')
  const lines = ['Title,Times Displayed,First Shown']
  for (const row of rows) {
    lines.push(
      [
        csvEscape(row.title),
        csvEscape(row.starts),
        csvEscape(formatElapsedMs(row.firstMs, { padMinutes: true }))
      ].join(',')
    )
  }
  return lines.join('\n')
}

export function formatRawTranscriptMarkdown(input: {
  title: string
  dateLabel?: string | null
  segments: readonly TranscriptSegment[]
  speakerLabelForSegment?: (segmentId: string) => string | null
}): string {
  const lines: string[] = [`# ${input.title.trim() || 'Service Transcript'}`]
  if (input.dateLabel?.trim()) lines.push(`_${input.dateLabel.trim()}_`)
  lines.push('')
  for (const seg of input.segments) {
    const ts = formatElapsedMs((seg.startServiceUs ?? 0) / 1000, { padMinutes: true })
    const speaker = input.speakerLabelForSegment?.(seg.id)?.trim()
    lines.push(speaker ? `**[${ts}] ${speaker}:** ${seg.text}` : `**[${ts}]** ${seg.text}`)
  }
  return lines.join('\n')
}

export function formatRawTranscriptJson(input: {
  serviceRunId: string
  title: string
  dateLabel?: string | null
  segments: readonly TranscriptSegment[]
  speakerLabelForSegment?: (segmentId: string) => string | null
}): string {
  return JSON.stringify(
    {
      serviceRunId: input.serviceRunId,
      title: input.title,
      date: input.dateLabel ?? null,
      segments: input.segments.map((seg) => ({
        id: seg.id,
        startMs: Math.round((seg.startServiceUs ?? 0) / 1000),
        endMs: Math.round((seg.endServiceUs ?? 0) / 1000),
        timestamp: formatElapsedMs((seg.startServiceUs ?? 0) / 1000, { padMinutes: true }),
        speaker: input.speakerLabelForSegment?.(seg.id) ?? null,
        text: seg.text
      }))
    },
    null,
    2
  )
}
