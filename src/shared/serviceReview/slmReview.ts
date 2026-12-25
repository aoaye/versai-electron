import { formatElapsedMs } from '../timeFormat'
import type { NoteSection } from '../serviceUnderstanding/notes/types'
import type { ReviewClock } from './dualClock'
import type { ReviewMarker } from './nleMarkers'

/** Prefix stored in `sourceHashes.slmModelId` so legacy deterministic dumps never bypass the SLM gate. */
export const SLM_REVIEW_SOURCE_KEY = 'slmModelId' as const
export const SLM_REVIEW_SECTION_ID = 'slm-service-summary' as const
export const SLM_REVIEW_TASK_LABEL = 'service-review-slm' as const

export interface SlmSeriesSuggestion {
  name: string
  isNew: boolean
  reason?: string
}

export interface SlmTopicalChapter {
  /** Offset in ms from service start (pre-trim). */
  startMs: number
  title: string
}

export interface SlmServiceReviewOutput {
  mainTheme: string
  keyPoints: string[]
  coreScriptures: string[]
  nextSteps: string[]
  suggestedTags: string[]
  suggestedSeries: SlmSeriesSuggestion | null
  discussionQuestions: string[]
  topicalChapters: SlmTopicalChapter[]
}

export interface SlmTranscriptChunk {
  index: number
  startMs: number
  endMs: number
  text: string
}

export interface HydratedScriptureRef {
  reference: string
  translation?: string | null
  text?: string | null
}

/** Normalize a list of free-form service tags: trim, collapse spaces, dedupe case-insensitively. */
export function normalizeServiceTags(raw: unknown, maxTags = 8): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const clean = item.replace(/\s+/gu, ' ').trim().slice(0, 40)
    if (!clean) continue
    const key = clean.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(clean)
    if (out.length >= maxTags) break
  }
  return out
}

export function parseTagsJson(raw: string | null | undefined): string[] {
  if (!raw) return []
  try {
    return normalizeServiceTags(JSON.parse(raw), 24)
  } catch {
    return []
  }
}

/**
 * Returns true only when a persisted NoteVersion was produced by a real local SLM
 * or explicitly locked/authored by the operator. Legacy deterministic `serviceNotesHost`
 * chunk dumps return false so they never bypass the `!slmConnected` gate.
 */
export function isSlmOrManualNoteVersion(
  note:
    | {
        sourceHashes?: Record<string, string> | null
        document?: { sections?: NoteSection[] | null } | null
      }
    | null
    | undefined
): boolean {
  if (!note) return false
  const slmModel = note.sourceHashes?.[SLM_REVIEW_SOURCE_KEY]?.trim()
  if (slmModel && slmModel !== 'deterministic-parser') return true
  const sections = note.document?.sections ?? []
  for (const section of sections) {
    for (const block of section.blocks ?? []) {
      if (block.kind === 'manual_locked' && block.manual?.text?.trim()) {
        return true
      }
    }
  }
  return false
}

/**
 * Split timestamped transcript segments into bounded chunks that fit local SLM context budgets.
 */
export function chunkTranscriptForSlm(
  segments: ReadonlyArray<{
    startServiceUs?: number | null
    endServiceUs?: number | null
    text: string
  }>,
  maxChars = 6000
): SlmTranscriptChunk[] {
  const safeMax = Math.max(200, maxChars)
  const chunks: SlmTranscriptChunk[] = []
  let lines: string[] = []
  let len = 0
  let chunkStartMs = 0
  let chunkEndMs = 0

  const flush = (): void => {
    if (!lines.length) return
    chunks.push({
      index: chunks.length,
      startMs: chunkStartMs,
      endMs: chunkEndMs,
      text: lines.join('\n')
    })
    lines = []
    len = 0
  }

  for (const seg of segments) {
    const clean = seg.text.replace(/\s+/gu, ' ').trim()
    if (!clean) continue
    const startMs = Math.max(0, Math.round((seg.startServiceUs ?? 0) / 1000))
    const endMs = Math.max(
      startMs,
      Math.round((seg.endServiceUs ?? seg.startServiceUs ?? 0) / 1000)
    )
    const stamp = formatElapsedMs(startMs, { padMinutes: true })
    const line = `[${stamp}] ${clean}`
    if (!lines.length) {
      chunkStartMs = startMs
      chunkEndMs = endMs
    }
    if (lines.length > 0 && len + line.length + 1 > safeMax) {
      flush()
      chunkStartMs = startMs
    }
    if (line.length > safeMax) {
      // Oversized single segment: split at safeMax boundary so no single chunk overflows context.
      if (lines.length > 0) flush()
      for (let offset = 0; offset < line.length; offset += safeMax) {
        const slice = line.slice(offset, offset + safeMax)
        chunks.push({
          index: chunks.length,
          startMs,
          endMs,
          text: slice
        })
      }
      continue
    }
    lines.push(line)
    len += line.length + 1
    chunkEndMs = Math.max(chunkEndMs, endMs)
  }
  flush()
  return chunks
}

/**
 * Resolve a raw SLM series suggestion against existing church series names.
 * Case-insensitive matches snap to the canonical existing name (`isNew: false`).
 */
export function resolveSeriesSuggestion(
  rawName: string | null | undefined,
  existingSeries: readonly string[],
  reason?: string | null
): SlmSeriesSuggestion | null {
  if (!rawName || typeof rawName !== 'string') return null
  const clean = rawName.replace(/\s+/gu, ' ').trim().slice(0, 80)
  if (!clean) return null
  const needle = clean.toLowerCase()
  const matched = existingSeries.find((s) => s.trim().toLowerCase() === needle)
  const cleanReason =
    typeof reason === 'string' && reason.trim()
      ? reason.replace(/\s+/gu, ' ').trim().slice(0, 180)
      : undefined
  if (matched) {
    return { name: matched.trim(), isNew: false, ...(cleanReason ? { reason: cleanReason } : {}) }
  }
  return { name: clean, isNew: true, ...(cleanReason ? { reason: cleanReason } : {}) }
}

function extractJsonObject(raw: string): string {
  const trimmed = raw.trim()
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenced ? fenced[1]!.trim() : trimmed
  const first = candidate.indexOf('{')
  const last = candidate.lastIndexOf('}')
  if (first === -1 || last <= first) {
    throw new Error('The local AI model did not return valid JSON for the service review.')
  }
  return candidate.slice(first, last + 1)
}

function cleanStringArray(raw: unknown, maxItems = 12, maxLen = 280): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const clean = item.replace(/\s+/gu, ' ').trim().slice(0, maxLen)
    if (!clean) continue
    const key = clean.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(clean)
    if (out.length >= maxItems) break
  }
  return out
}

function parseTimestampMs(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) return Math.round(raw)
  if (typeof raw === 'string') {
    const parts = raw
      .trim()
      .split(':')
      .map((p) => Number(p))
    if (parts.length === 2 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
      return (parts[0]! * 60 + parts[1]!) * 1000
    }
    if (parts.length === 3 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
      return (parts[0]! * 3600 + parts[1]! * 60 + parts[2]!) * 1000
    }
  }
  return null
}

/**
 * Validate and normalize raw SLM output into a structured `SlmServiceReviewOutput`.
 */
export function parseSlmReviewResponse(
  rawText: string,
  existingSeries: readonly string[] = []
): SlmServiceReviewOutput {
  const jsonText = extractJsonObject(rawText)
  let parsed: Record<string, unknown>
  try {
    const value = JSON.parse(jsonText) as unknown
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('Root JSON value must be an object.')
    }
    parsed = value as Record<string, unknown>
  } catch {
    throw new Error('The local AI model returned unreadable JSON for the service review.')
  }

  const mainTheme =
    typeof parsed.mainTheme === 'string'
      ? parsed.mainTheme.replace(/\s+/gu, ' ').trim().slice(0, 600)
      : ''
  if (!mainTheme) {
    throw new Error('The local AI model returned an empty service summary.')
  }

  const rawSeries = parsed.suggestedSeries
  let seriesName: string | null = null
  let seriesReason: string | null = null
  if (typeof rawSeries === 'string') {
    seriesName = rawSeries
  } else if (rawSeries && typeof rawSeries === 'object' && !Array.isArray(rawSeries)) {
    const obj = rawSeries as Record<string, unknown>
    if (typeof obj.name === 'string') seriesName = obj.name
    if (typeof obj.reason === 'string') seriesReason = obj.reason
  }

  const rawChapters = Array.isArray(parsed.topicalChapters) ? parsed.topicalChapters : []
  const topicalChapters: SlmTopicalChapter[] = []
  for (const ch of rawChapters) {
    if (!ch || typeof ch !== 'object' || Array.isArray(ch)) continue
    const obj = ch as Record<string, unknown>
    const startMs = parseTimestampMs(obj.startMs ?? obj.timestamp ?? obj.time)
    const title =
      typeof obj.title === 'string' ? obj.title.replace(/\s+/gu, ' ').trim().slice(0, 120) : ''
    if (startMs == null || !title) continue
    topicalChapters.push({ startMs, title })
  }
  topicalChapters.sort((a, b) => a.startMs - b.startMs)

  return {
    mainTheme,
    keyPoints: cleanStringArray(parsed.keyPoints, 10, 320),
    coreScriptures: cleanStringArray(parsed.coreScriptures, 16, 120),
    nextSteps: cleanStringArray(parsed.nextSteps, 10, 280),
    suggestedTags: normalizeServiceTags(parsed.suggestedTags ?? parsed.tags, 8),
    suggestedSeries: resolveSeriesSuggestion(seriesName, existingSeries, seriesReason),
    discussionQuestions: cleanStringArray(parsed.discussionQuestions, 8, 280),
    topicalChapters: topicalChapters.slice(0, 24)
  }
}

/** Format structured SLM output as clean editable Markdown for the Summary tab. */
export function formatSlmSummaryMarkdown(review: SlmServiceReviewOutput): string {
  const sections: string[] = ['## Main Theme', review.mainTheme]
  if (review.keyPoints.length) {
    sections.push('', '## Key Points', ...review.keyPoints.map((p) => `- ${p}`))
  }
  if (review.coreScriptures.length) {
    sections.push('', '## Core Scriptures', ...review.coreScriptures.map((s) => `- ${s}`))
  }
  if (review.nextSteps.length) {
    sections.push('', '## Next Steps / Takeaways', ...review.nextSteps.map((n) => `- ${n}`))
  }
  return sections.join('\n')
}

/**
 * Format a congregation-ready Study Guide Markdown document with hydrated scripture text,
 * service metadata (title, date, series, tags), highlights, and discussion questions.
 */
export function formatSlmStudyGuideMarkdown(input: {
  title: string
  dateLabel: string
  series?: string | null
  tags?: readonly string[]
  review: SlmServiceReviewOutput
  scriptures: readonly HydratedScriptureRef[]
  highlights?: readonly string[]
}): string {
  const lines: string[] = [`# ${input.title}`, '']
  const meta: string[] = [`**Date:** ${input.dateLabel}`]
  if (input.series?.trim()) meta.push(`**Series:** ${input.series.trim()}`)
  if (input.tags?.length) meta.push(`**Tags:** ${input.tags.join(', ')}`)
  lines.push(meta.join(' · '))

  lines.push('', '## Main Theme', '', input.review.mainTheme)

  if (input.review.keyPoints.length) {
    lines.push('', '## Key Points', '')
    for (const point of input.review.keyPoints) lines.push(`- ${point}`)
  }

  if (input.scriptures.length) {
    lines.push('', '## Scriptures')
    const seen = new Set<string>()
    for (const s of input.scriptures) {
      const ref = s.reference.replace(/\s+/gu, ' ').trim()
      if (!ref) continue
      const key = ref.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      const label = s.translation?.trim() ? `${ref} (${s.translation.trim()})` : ref
      lines.push('', `### ${label}`)
      if (s.text?.trim()) {
        lines.push('', `> ${s.text.replace(/\s+/gu, ' ').trim()}`)
      }
    }
  }

  if (input.review.nextSteps.length) {
    lines.push('', '## Next Steps / Takeaways', '')
    for (const step of input.review.nextSteps) lines.push(`- ${step}`)
  }

  if (input.highlights?.length) {
    const cleanHighlights = input.highlights
      .map((h) => h.replace(/\s+/gu, ' ').trim())
      .filter(Boolean)
    if (cleanHighlights.length) {
      lines.push('', '## Highlights', '')
      for (const quote of cleanHighlights) lines.push(`- “${quote}”`)
    }
  }

  if (input.review.discussionQuestions.length) {
    lines.push('', '## Discussion Questions', '')
    input.review.discussionQuestions.forEach((q, idx) => lines.push(`${idx + 1}. ${q}`))
  }

  return lines.join('\n')
}

/**
 * Merge structural markers with SLM-identified topical transitions into YouTube chapters.
 * Enforces `00:00` start, `>= 10s` spacing, `>= 3` chapters, and title/scripture deduplication.
 */
export function formatSlmYouTubeChapters(input: {
  markers: readonly ReviewMarker[]
  topicalChapters: readonly SlmTopicalChapter[]
  clock: ReviewClock
  endMs: number | null
}): string {
  const candidates: Array<{ ms: number; title: string; priority: number }> = []
  for (const ch of input.topicalChapters) {
    const resolved = input.clock.resolve(ch.startMs * 1000)
    if (!resolved.inWindow) continue
    candidates.push({
      ms: Math.max(0, Math.floor(resolved.relativeMs / 1000) * 1000),
      title: ch.title.replace(/\s+/gu, ' ').trim().slice(0, 120),
      priority: 2
    })
  }
  for (const marker of input.markers) {
    if (marker.kind === 'Song end') continue
    const resolved = input.clock.resolve(marker.serviceUs)
    if (!resolved.inWindow) continue
    const title = marker.title.replace(/\s+/gu, ' ').trim().slice(0, 120)
    if (!title) continue
    candidates.push({
      ms: Math.max(0, Math.floor(resolved.relativeMs / 1000) * 1000),
      title,
      priority: marker.kind === 'Song start' ? 3 : 1
    })
  }
  candidates.sort((a, b) => a.ms - b.ms || b.priority - a.priority)

  const chapters: Array<{ ms: number; title: string }> = [{ ms: 0, title: 'Opening' }]
  const seenTitles = new Set<string>()
  for (const c of candidates) {
    const key = c.title.toLowerCase()
    if (c.ms === 0 && chapters[0]!.title === 'Opening') {
      chapters[0]!.title = c.title
      seenTitles.add(key)
      continue
    }
    if (seenTitles.has(key)) continue
    if (c.ms - chapters[chapters.length - 1]!.ms < 10_000) continue
    if (input.endMs != null && input.endMs - c.ms < 10_000) continue
    chapters.push({ ms: c.ms, title: c.title })
    seenTitles.add(key)
  }

  if (chapters.length < 3) {
    throw new Error(
      'YouTube needs at least three chapters of ten seconds each. Add more spaced markers or regenerate with a longer transcript.'
    )
  }
  return chapters.map((c) => `${formatElapsedMs(c.ms, { padMinutes: true })} ${c.title}`).join('\n')
}
