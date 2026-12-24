import { csvEscape } from './recapAndExports'
import { formatReviewFrame, type ReviewClock } from './dualClock'
import type { TimeCodeFrameRateKey } from '../timeCode/types'
import { frameRateKeyFor } from '../timeCode/smpte'

export interface ReviewMarker {
  serviceUs: number
  title: string
  kind: string
}

interface MarkerRow {
  title: string
  kind: string
  source: string
  start: string
  end: string
  rate: TimeCodeFrameRateKey
}

function clean(value: string): string {
  return value.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').trim()
}

function markerRows(markers: readonly ReviewMarker[], clock: ReviewClock): MarkerRow[] {
  const rows: MarkerRow[] = []
  const seen = new Set<string>()
  const ordered = markers
    .filter((m) => Number.isSafeInteger(m.serviceUs))
    .sort((a, b) => a.serviceUs - b.serviceUs)
  for (const marker of ordered) {
    const { inWindow, absolute, frame, frameRate, dropFrame, source } = clock.resolve(
      marker.serviceUs
    )
    if (!inWindow) continue
    if (frame == null || frameRate == null) {
      throw new Error(
        'Marker timecode unavailable. Check the service start time or choose a range with hardware timecode.'
      )
    }
    const rate = frameRateKeyFor(frameRate, dropFrame)
    if (rows.length && rows[0].rate !== rate) {
      throw new Error('Mixed frame rates or drop-frame modes. Export one timecode range at a time.')
    }
    const kind = clean(marker.kind) || 'Marker'
    const title = clean(marker.title) || kind
    const key = JSON.stringify([marker.serviceUs, kind, title])
    if (seen.has(key)) continue
    seen.add(key)
    rows.push({
      title,
      kind,
      source,
      start: absolute,
      end: formatReviewFrame(frame + 1, frameRate, dropFrame),
      rate
    })
  }
  if (!rows.length) throw new Error('No editor markers in the selected range.')
  return rows
}

export function formatMarkersCsv(markers: readonly ReviewMarker[], clock: ReviewClock): string {
  const lines = ['Marker Name,Description,In,Out,Duration,Marker Type']
  for (const row of markerRows(markers, clock)) {
    const description = [row.kind, row.source, row.rate].join(' · ')
    lines.push(
      [
        csvEscape(row.title),
        csvEscape(description),
        row.start,
        row.end,
        '00:00:00:01',
        'Comment'
      ].join(',')
    )
  }
  return lines.join('\r\n') + '\r\n'
}

export function formatMarkersEdl(markers: readonly ReviewMarker[], clock: ReviewClock): string {
  const rows = markerRows(markers, clock)
  if (rows.length > 999)
    throw new Error('CMX 3600 supports up to 999 events. Export a shorter range.')
  const lines = [
    'TITLE: VersAI Markers',
    'FCM: ' + (rows[0].rate === '29.97-DF' ? 'DROP FRAME' : 'NON-DROP FRAME'),
    ''
  ]
  rows.forEach((row, i) => {
    const event = String(i + 1).padStart(3, '0')
    // Resolve reads the record in/out pair and pipe-delimited marker metadata.
    const span = row.start + ' ' + row.end
    const name = row.title.replace(/\|/g, '/')
    const note = [row.kind, row.source, row.rate].join(' - ').replace(/\|/g, '/')
    lines.push(
      event + '  AX       V     C        ' + span + ' ' + span,
      note + ' |C:Blue |M:' + name + ' |D:1',
      ''
    )
  })
  return lines.join('\r\n')
}
