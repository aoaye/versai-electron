/**
 * Presentation helpers for the Archive workspace (VRS-271).
 *
 * These are pure formatters — no store access, no window.api calls. Kept
 * separate so component smoke tests can import them without pulling in the
 * IPC surface.
 */

import type {
  ArchivedServiceSummary,
  ArchiveLifecycleState,
  ArchiveSourceKey
} from '../../../../shared/serviceArchive'
import type { TranscriptRetentionMode } from '../../../../shared/serviceTranscript'

export const ARCHIVE_LIFECYCLE_LABEL: Record<ArchiveLifecycleState, string> = {
  DRAFT: 'Draft',
  FINALIZED: 'Finalized',
  REOPENED: 'Reopened',
  TOMBSTONED: 'Tombstoned',
  DELETED: 'Deleted'
}

export const ARCHIVE_RETENTION_LABEL: Record<TranscriptRetentionMode, string> = {
  OFF: 'Retention off',
  SESSION_ONLY: 'Session only',
  SAVE_LOCAL: 'Save local'
}

export const ARCHIVE_SOURCE_KEY_LABEL: Record<ArchiveSourceKey, string> = {
  transcript: 'Transcript',
  topics: 'Topics',
  facts: 'Facts',
  notes: 'Notes',
  plans: 'Plans',
  timelines: 'Timelines'
}

const DATE_FORMATTER = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric'
})

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
})

export function formatArchiveDate(iso: string | null): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return DATE_FORMATTER.format(date)
}

export function formatArchiveDateTime(iso: string | null): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return DATE_TIME_FORMATTER.format(date)
}

export function archiveServiceTitle(summary: ArchivedServiceSummary): string {
  return summary.title?.trim() || 'Untitled service'
}

export function formatServiceDuration(startedAt: string | null, endedAt: string | null): string {
  if (!startedAt || !endedAt) return ''
  const startMs = new Date(startedAt).getTime()
  const endMs = new Date(endedAt).getTime()
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return ''
  const totalMin = Math.round((endMs - startMs) / 60_000)
  if (totalMin < 60) return `${Math.max(1, totalMin)}m`
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  return m === 0 ? `${h}h` : `${h}h ${String(m).padStart(2, '0')}m`
}

export function archiveServiceSecondary(summary: ArchivedServiceSummary): string {
  const parts: string[] = []
  if (summary.startedAt) parts.push(formatArchiveDate(summary.startedAt))
  const dur = formatServiceDuration(summary.startedAt, summary.endedAt)
  if (dur) parts.push(dur)
  return parts.join(' · ')
}

export type ArchiveDatePreset = '7d' | 'month'

function formatLocalIsoDate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * Computes local-calendar YYYY-MM-DD bounds for Archive date filter presets.
 */
export function computeArchiveDatePresetRange(
  preset: ArchiveDatePreset,
  now: Date = new Date()
): { dateFrom: string; dateTo: string } {
  const to = formatLocalIsoDate(now)
  if (preset === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1)
    return { dateFrom: formatLocalIsoDate(start), dateTo: to }
  }
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6)
  return { dateFrom: formatLocalIsoDate(start), dateTo: to }
}
