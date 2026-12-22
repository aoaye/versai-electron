import type { ServiceEvent } from '../serviceEvents'
import type { FactOccurrence } from '../serviceUnderstanding/facts'
import type { AlignmentPair } from '../serviceUnderstanding/planActual/types'

export type LiveLogStatus = 'all' | 'displayed' | 'missed' | 'unused'
export type LiveLogContentType = 'all' | 'scriptures' | 'songs' | 'slides_media'

export interface LiveLogItem {
  id: string
  status: LiveLogStatus
  contentType: Exclude<LiveLogContentType, 'all'>
  title: string
  startMs: number | null
  triggerSource?: string | null
  translation?: string | null
  impromptu: boolean
}

export interface LiveLogEntry extends LiveLogItem {
  /** When consecutive verses are collapsed, lists every member event. */
  members: LiveLogItem[]
}

export interface ParsedScriptureRef {
  book: string
  chapter: number
  verse: number
  translation: string | null
}

const SCRIPTURE_SINGLE_VERSE_RE =
  /^((?:[1-3]\s+)?[A-Za-z][A-Za-z\s]+?)\s+(\d+):(\d+)(?:\s*\(([A-Z0-9]{2,8})\))?$/

export function parseSingleVerseTitle(title: string): ParsedScriptureRef | null {
  const match = SCRIPTURE_SINGLE_VERSE_RE.exec(title.trim())
  if (!match) return null
  const book = (match[1] ?? '').trim()
  const chapter = Number.parseInt(match[2] ?? '', 10)
  const verse = Number.parseInt(match[3] ?? '', 10)
  if (!book || !Number.isFinite(chapter) || !Number.isFinite(verse)) return null
  return {
    book,
    chapter,
    verse,
    translation: match[4] ?? null
  }
}

function classifyItemType(itemType: string | undefined): Exclude<LiveLogContentType, 'all'> {
  const norm = (itemType ?? '').toLowerCase()
  if (norm === 'scripture') return 'scriptures'
  if (norm === 'song') return 'songs'
  return 'slides_media'
}

function inferTranslationFromTitle(title: string): string | null {
  const m = /\(([A-Z0-9]{2,8})\)\s*$/.exec(title.trim())
  return m?.[1] ?? null
}

export function buildLiveLogItems(input: {
  events: ServiceEvent[]
  factOccurrences?: FactOccurrence[]
  alignmentPairs?: AlignmentPair[]
}): LiveLogItem[] {
  const { events, factOccurrences = [], alignmentPairs = [] } = input
  const replaced = new Set(events.map((e) => e.supersedesEventId).filter(Boolean))
  const hasAgenda = alignmentPairs.length > 0

  const plannedMatchIds = new Set<string>()
  const addedMatchIds = new Set<string>()
  for (const pair of alignmentPairs) {
    if (pair.actualOccurrenceId) {
      if (pair.observation === 'ADDED') addedMatchIds.add(pair.actualOccurrenceId)
      else plannedMatchIds.add(pair.actualOccurrenceId)
    }
  }

  const items: LiveLogItem[] = []
  const displayedTitles = new Set<string>()

  for (const event of events) {
    if (event.eventType !== 'AGENDA_ITEM_DISPLAYED' || replaced.has(event.id)) continue
    const payload = event.payload
    if (!('itemType' in payload)) continue
    const title = (payload.title ?? payload.itemType).trim()
    displayedTitles.add(title.toLowerCase())
    const triggerSource =
      'triggerSource' in payload && typeof payload.triggerSource === 'string'
        ? payload.triggerSource
        : null
    const translation =
      ('translation' in payload && typeof payload.translation === 'string'
        ? payload.translation
        : null) ?? inferTranslationFromTitle(title)
    const impromptu =
      hasAgenda &&
      (addedMatchIds.has(event.id) ||
        addedMatchIds.has(payload.itemId) ||
        (!plannedMatchIds.has(event.id) &&
          !plannedMatchIds.has(payload.itemId) &&
          triggerSource !== 'planned_agenda'))
    items.push({
      id: event.id,
      status: 'displayed',
      contentType: classifyItemType(payload.itemType),
      title,
      startMs: event.startMs,
      triggerSource,
      translation,
      impromptu
    })
  }

  // Missed (spoken in transcript, never shown on screen)
  for (const fact of factOccurrences) {
    if (fact.kind !== 'MENTIONED_SCRIPTURE') continue
    if (fact.status === 'DISMISSED') continue
    const title = (fact.payload?.label ?? '').trim()
    if (!title || displayedTitles.has(title.toLowerCase())) continue
    const startMs = Math.max(0, Math.round(fact.startServiceUs / 1000))
    items.push({
      id: `missed:${fact.id}`,
      status: 'missed',
      contentType: 'scriptures',
      title,
      startMs,
      triggerSource: 'transcript',
      translation: inferTranslationFromTitle(title),
      impromptu: false
    })
  }

  // Unused from Agenda — planned items that were skipped/removed
  for (const pair of alignmentPairs) {
    if (pair.observation !== 'SKIPPED') continue
    const title = (
      pair.evidence?.titleKey ??
      pair.evidence?.notes ??
      pair.plannedItemId ??
      ''
    ).trim()
    if (!title) continue
    items.push({
      id: `unused:${pair.id}`,
      status: 'unused',
      contentType: classifyItemType(undefined),
      title,
      startMs: null,
      triggerSource: 'planned_agenda',
      translation: null,
      impromptu: false
    })
  }

  return items.sort((a, b) => {
    if (a.startMs == null && b.startMs == null) return 0
    if (a.startMs == null) return 1
    if (b.startMs == null) return -1
    return a.startMs - b.startMs
  })
}

/**
 * Collapse consecutive single-verse displayed scripture projections in the same
 * book & chapter (e.g. Ephesians 6:10, 6:11, 6:12 -> Ephesians 6:10–12).
 */
export function collapseConsecutiveVerses(items: readonly LiveLogItem[]): LiveLogEntry[] {
  const result: LiveLogEntry[] = []

  for (const item of items) {
    const prev = result[result.length - 1]
    if (
      prev &&
      prev.status === 'displayed' &&
      item.status === 'displayed' &&
      prev.contentType === 'scriptures' &&
      item.contentType === 'scriptures'
    ) {
      const prevFirst = prev.members[0]!
      const prevLast = prev.members[prev.members.length - 1]!
      const parsedFirst = parseSingleVerseTitle(prevFirst.title)
      const parsedLast = parseSingleVerseTitle(prevLast.title)
      const parsedCur = parseSingleVerseTitle(item.title)
      if (
        parsedFirst &&
        parsedLast &&
        parsedCur &&
        parsedFirst.book.toLowerCase() === parsedCur.book.toLowerCase() &&
        parsedFirst.chapter === parsedCur.chapter &&
        (parsedCur.verse === parsedLast.verse + 1 || parsedCur.verse === parsedLast.verse)
      ) {
        const minVerse = Math.min(parsedFirst.verse, parsedCur.verse)
        const maxVerse = Math.max(parsedLast.verse, parsedCur.verse)
        const suffix = parsedFirst.translation ? ` (${parsedFirst.translation})` : ''
        prev.members.push(item)
        prev.title =
          minVerse === maxVerse
            ? `${parsedFirst.book} ${parsedFirst.chapter}:${minVerse}${suffix}`
            : `${parsedFirst.book} ${parsedFirst.chapter}:${minVerse}–${maxVerse}${suffix}`
        prev.impromptu = prev.impromptu || item.impromptu
        continue
      }
    }
    result.push({
      ...item,
      members: [item]
    })
  }
  return result
}

export function getAvailableContentTypes(
  items: readonly LiveLogItem[],
  status: LiveLogStatus
): Array<Exclude<LiveLogContentType, 'all'>> {
  const present = new Set<Exclude<LiveLogContentType, 'all'>>()
  for (const item of items) {
    if (status === 'all' || item.status === status) present.add(item.contentType)
  }
  const order: Array<Exclude<LiveLogContentType, 'all'>> = ['scriptures', 'songs', 'slides_media']
  return order.filter((t) => present.has(t))
}

export function filterLiveLog(
  entries: readonly LiveLogEntry[],
  options: {
    status: LiveLogStatus
    contentType: LiveLogContentType
    impromptuOnly?: boolean
  }
): LiveLogEntry[] {
  return entries.filter((entry) => {
    if (options.status !== 'all' && entry.status !== options.status) return false
    if (options.contentType !== 'all' && entry.contentType !== options.contentType) return false
    if (options.impromptuOnly && !entry.impromptu) return false
    return true
  })
}

export function formatScriptureList(entries: readonly LiveLogEntry[]): string {
  const seen = new Set<string>()
  const out: string[] = []
  for (const entry of entries) {
    if (entry.contentType !== 'scriptures') continue
    const key = entry.title.trim().toLowerCase()
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(entry.title.trim())
  }
  return out.join('\n')
}
