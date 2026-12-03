import type { ScriptureTriggerSource } from '../../../../shared/serviceEvents'
import type { FactOccurrence } from '../../../../shared/serviceUnderstanding/facts/types'

export type GroupedFactEntry =
  | {
      type: 'single'
      id: string
      occurrence: FactOccurrence
    }
  | {
      type: 'group'
      id: string
      groupKind: 'song' | 'scripture'
      label: string
      children: FactOccurrence[]
      triggerSource?: ScriptureTriggerSource
    }

interface ParsedVerseRef {
  book: string
  chapter: number
  verseStart: number
  verseEnd: number
}

const VERSE_REF_RE = /^(.+?)\s+(\d+):(\d+)(?:\s*[-–—]\s*(\d+))?(?:\s*\([^)]+\))?$/

function parseSimpleVerseRef(label: string): ParsedVerseRef | null {
  const m = VERSE_REF_RE.exec(label.trim())
  if (!m) return null
  const book = m[1]!.trim()
  const chapter = Number.parseInt(m[2]!, 10)
  const verseStart = Number.parseInt(m[3]!, 10)
  const verseEnd = m[4] ? Number.parseInt(m[4], 10) : verseStart
  if (!Number.isFinite(chapter) || !Number.isFinite(verseStart) || !Number.isFinite(verseEnd)) {
    return null
  }
  return { book, chapter, verseStart, verseEnd }
}

function normalizeSongKey(occ: FactOccurrence): string {
  const base = (occ.payload.resourceId || occ.payload.label).trim().toLowerCase()
  return base.replace(/\s*\(\d+\s*slides?\)$/i, '')
}

function makeSongGroup(children: FactOccurrence[]): GroupedFactEntry {
  const first = children[0]!
  if (children.length === 1) {
    return { type: 'single', id: first.id, occurrence: first }
  }
  const baseLabel = first.payload.label.trim() || first.payload.resourceId || 'Song'
  return {
    type: 'group',
    id: `group-song-${first.id}`,
    groupKind: 'song',
    label: `${baseLabel} (${children.length} slides)`,
    children
  }
}

function makeScriptureGroup(
  book: string,
  chapter: number,
  minVerse: number,
  maxVerse: number,
  children: FactOccurrence[]
): GroupedFactEntry {
  const first = children[0]!
  if (children.length === 1) {
    return { type: 'single', id: first.id, occurrence: first }
  }
  const rangePart = minVerse === maxVerse ? `${minVerse}` : `${minVerse}–${maxVerse}`
  const countLabel =
    minVerse === maxVerse ? `${children.length} displays` : `${children.length} verses`
  const triggerSource = children.find((c) => c.payload.triggerSource)?.payload.triggerSource
  return {
    type: 'group',
    id: `group-scripture-${first.id}`,
    groupKind: 'scripture',
    label: `${book} ${chapter}:${rangePart} (${countLabel})`,
    children,
    ...(triggerSource ? { triggerSource } : {})
  }
}

/**
 * Collapses repeated `DISPLAYED_SONG` slides and sequential same-chapter
 * `DISPLAYED_SCRIPTURE` verses into expandable parent rows while keeping
 * single standalone items flat.
 */
export function groupFactOccurrences(occurrences: readonly FactOccurrence[]): GroupedFactEntry[] {
  const out: GroupedFactEntry[] = []
  let i = 0

  while (i < occurrences.length) {
    const cur = occurrences[i]!

    if (cur.kind === 'DISPLAYED_SONG') {
      const key = normalizeSongKey(cur)
      const bucket: FactOccurrence[] = [cur]
      let j = i + 1
      while (
        j < occurrences.length &&
        occurrences[j]!.kind === 'DISPLAYED_SONG' &&
        normalizeSongKey(occurrences[j]!) === key
      ) {
        bucket.push(occurrences[j]!)
        j += 1
      }
      out.push(makeSongGroup(bucket))
      i = j
      continue
    }

    if (cur.kind === 'DISPLAYED_SCRIPTURE') {
      const parsedCur = parseSimpleVerseRef(cur.payload.label)
      if (!parsedCur) {
        out.push({ type: 'single', id: cur.id, occurrence: cur })
        i += 1
        continue
      }
      const bucket: FactOccurrence[] = [cur]
      let minV = parsedCur.verseStart
      let maxV = parsedCur.verseEnd
      let j = i + 1
      while (j < occurrences.length && occurrences[j]!.kind === 'DISPLAYED_SCRIPTURE') {
        const nextParsed = parseSimpleVerseRef(occurrences[j]!.payload.label)
        if (
          !nextParsed ||
          nextParsed.book.toLowerCase() !== parsedCur.book.toLowerCase() ||
          nextParsed.chapter !== parsedCur.chapter ||
          nextParsed.verseStart > maxV + 1 ||
          nextParsed.verseEnd < minV - 1
        ) {
          break
        }
        minV = Math.min(minV, nextParsed.verseStart)
        maxV = Math.max(maxV, nextParsed.verseEnd)
        bucket.push(occurrences[j]!)
        j += 1
      }
      out.push(makeScriptureGroup(parsedCur.book, parsedCur.chapter, minV, maxV, bucket))
      i = j
      continue
    }

    out.push({ type: 'single', id: cur.id, occurrence: cur })
    i += 1
  }

  return out
}
