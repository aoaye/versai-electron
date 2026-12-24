import type { ServiceEvent } from '../serviceEvents'
import type { TranscriptSegment } from '../serviceTranscript'
import type { NoteVersion } from '../serviceUnderstanding/notes/types'
import { formatElapsedMs } from '../timeFormat'
import type { ReviewClock } from './dualClock'
import type { LiveLogItem } from './liveLog'
import type { ReviewMarker } from './nleMarkers'

const singleLine = (text: string): string => text.replace(/\s+/gu, ' ').trim()
const stamp = (ms: number): string => formatElapsedMs(ms, { padMinutes: true })

export function reviewMarkersForExport(
  events: ServiceEvent[],
  items: LiveLogItem[],
  highlights: TranscriptSegment[],
  notes: Record<string, string>,
  trimEndMs?: number | null
): ReviewMarker[] {
  const markers: ReviewMarker[] = []
  const replaced = new Set(events.map((e) => e.supersedesEventId))
  const songStarts = new Set<string>()
  const displayedSongs = new Map<string, string>()
  for (const e of events) {
    if (replaced.has(e.id)) continue
    if (
      e.eventType === 'AGENDA_ITEM_DISPLAYED' &&
      'itemType' in e.payload &&
      e.payload.itemType === 'song'
    )
      displayedSongs.set(e.id, e.payload.itemId)
    if (e.eventType !== 'SONG_STARTED' && e.eventType !== 'SONG_ENDED') continue
    const title = ('title' in e.payload && e.payload.title) || 'Song'
    if (e.eventType === 'SONG_STARTED')
      songStarts.add(('itemId' in e.payload && e.payload.itemId) || e.startMs + '|' + title)
    markers.push({
      serviceUs: e.startMs * 1000,
      title,
      kind: e.eventType === 'SONG_STARTED' ? 'Song start' : 'Song end'
    })
  }
  for (const item of items) {
    if (item.status !== 'displayed' || item.startMs == null || item.contentType === 'slides_media')
      continue
    if (
      item.contentType === 'songs' &&
      songStarts.has(displayedSongs.get(item.id) ?? item.startMs + '|' + item.title)
    )
      continue
    markers.push({
      serviceUs: item.startMs * 1000,
      title: item.title,
      kind: item.contentType === 'songs' ? 'Song start' : 'Scripture'
    })
  }
  for (const seg of highlights) {
    if (
      seg.startServiceUs == null ||
      (trimEndMs != null && (seg.endServiceUs == null || seg.endServiceUs > trimEndMs * 1000))
    )
      continue
    const note = notes[seg.id]?.trim()
    markers.push({
      serviceUs: seg.startServiceUs,
      title: note || seg.text,
      kind: note ? 'Marker' : 'Highlight'
    })
  }
  return markers.sort((a, b) => a.serviceUs - b.serviceUs)
}

// Chapter lists need three timestamps starting at zero, at least ten seconds apart.
// https://support.google.com/youtube/answer/9884579
export function formatReviewChapters(
  markers: ReviewMarker[],
  clock: ReviewClock,
  endMs: number | null
): string {
  const chapters = [{ ms: 0, title: 'Opening' }]
  for (const marker of markers) {
    if (marker.kind === 'Song end') continue
    const { relativeMs, inWindow } = clock.resolve(marker.serviceUs)
    if (!inWindow) continue
    const ms = Math.floor(relativeMs / 1000) * 1000
    const title = singleLine(marker.title).slice(0, 120)
    if (!title) continue
    if (ms === 0 && chapters[0].title === 'Opening') chapters[0].title = title
    if (ms - chapters[chapters.length - 1].ms < 10000 || (endMs != null && endMs - ms < 10000))
      continue
    chapters.push({ ms, title })
  }
  if (chapters.length < 3)
    throw new Error(
      'YouTube needs at least three chapters of ten seconds each. Add more spaced markers in the selected range.'
    )
  return chapters.map((c) => stamp(c.ms) + ' ' + c.title).join('\n')
}

export function formatReviewGuide(input: {
  title: string
  date: string
  clock: ReviewClock
  notes?: NoteVersion | null
  highlights: TranscriptSegment[]
  items: LiveLogItem[]
  markdown: boolean
  trimEndMs?: number | null
}): string {
  const { clock, notes, markdown } = input
  const lines: string[] = []
  const plain = (s: string): string =>
    markdown ? singleLine(s).replace(/[\\`*_{}[\]()<>#+.!|~-]/g, '\\$&') : singleLine(s)
  const heading = (title: string): void => {
    lines.push('', (markdown ? '## ' : '') + plain(title), '')
  }
  if (notes?.status === 'ACCEPTED') {
    for (const section of notes.document.sections) {
      const time = clock.resolve(section.startServiceUs)
      if (
        !time.inWindow ||
        (input.trimEndMs != null && section.endServiceUs > input.trimEndMs * 1000)
      )
        continue
      const body = section.blocks.flatMap((block) => {
        if (block.kind === 'claim' && !block.claim.unsupported) return [block.claim.text]
        if (block.kind === 'manual_locked') return [block.manual.text]
        if (block.kind === 'exact_quote') return ['“' + block.exactQuote.quoteText + '”']
        return []
      })
      if (body.length) {
        heading(stamp(time.relativeMs) + ' ' + section.title)
        lines.push(...body.map(plain))
      }
    }
  }
  const verses = input.items.flatMap((item) => {
    if (item.status !== 'displayed' || item.contentType !== 'scriptures' || item.startMs == null)
      return []
    const time = clock.resolve(item.startMs * 1000)
    return time.inWindow ? [stamp(time.relativeMs) + '  ' + plain(item.title)] : []
  })
  if (verses.length) {
    heading('Scriptures')
    lines.push(...new Set(verses))
  }
  const quotes = input.highlights.flatMap((seg) => {
    if (
      seg.startServiceUs == null ||
      (input.trimEndMs != null &&
        (seg.endServiceUs == null || seg.endServiceUs > input.trimEndMs * 1000))
    )
      return []
    const time = clock.resolve(seg.startServiceUs)
    return time.inWindow ? [stamp(time.relativeMs) + '  ' + plain(seg.text)] : []
  })
  if (quotes.length) {
    heading('Highlights')
    lines.push(...quotes)
  }
  if (!lines.length)
    throw new Error(
      'No reviewed material in this range. Highlight a transcript passage or include a displayed scripture.'
    )
  return [(markdown ? '# ' : '') + plain(input.title), plain(input.date), ...lines].join('\n')
}
