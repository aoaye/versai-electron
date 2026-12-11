import type { CaptionCue, RecordingLyrics } from './prepareLyrics'
import type { EditKind } from '../structuredGeneration/tasks/lyricCopyedit'

export interface ReviewSuggestion {
  row: number
  before: string
  after: string
  reason: string
  kind: EditKind
}
export interface VocalNote {
  text: string
  role: 'leader' | 'congregation' | 'backing' | 'omit' | 'section'
  row: number
}
export interface LyricReviewSource {
  original: string
  recording?: RecordingLyrics
  reference?: string
  attribution?: string
  notes: VocalNote[]
  lastReviewDurationMs?: number
}
export type TimedWord = { text: string; startMs: number; index: number }

export function lyricWord(value: string): string {
  return value
    .toLocaleLowerCase()
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}]+/gu, '')
}
function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function suggestLyricCorrections(
  text: string,
  glossary: string,
  reference: string
): ReviewSuggestion[] {
  const refs = reference
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean)
  const terms = glossary
    .split('\n')
    .map((line) => line.split('=>').map((x) => x.trim()))
    .filter((parts) => parts.length === 2 && parts.every(Boolean))
  const result: ReviewSuggestion[] = []
  // Only flag repeated multi-line passages that the source already separates.
  const seenPassages = new Set<string>()
  let passageRow = 0
  for (const passage of text.split(/(\n[ \t]*\n(?:[ \t]*\n)*)/)) {
    const lines = passage.split('\n')
    const key = lines.map(lyricWord).join(' ')
    if (passage.trim() && lines.length > 1 && seenPassages.has(key)) {
      result.push({
        row: passageRow,
        before: lines[0],
        after: lines[0],
        reason: 'Repeated passage · possible section start',
        kind: 'section'
      })
    }
    if (passage.trim()) seenPassages.add(key)
    passageRow += lines.length - 1
  }
  for (const [row, before] of text.split('\n').entries()) {
    if (!before.trim()) continue
    let after = before
      .replace(/[\u200b\ufeff]/g, '')
      .trim()
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/(^|\s)\|(?=\s|$)/g, '$1I')
    for (const [from, to] of terms)
      after = after.replace(
        new RegExp('(?<![\\p{L}\\p{N}])' + escapeRegex(from) + '(?![\\p{L}\\p{N}])', 'giu'),
        () => to
      )
    const add = (replacement: string, reason: string, kind: EditKind): void => {
      result.push({ row, before, after: replacement, reason, kind })
    }
    if (after !== before) add(after, 'Whitespace, OCR or church glossary', 'OCR')
    if (
      /^(?:\[(?:music|applause|instrumental)\]|\((?:music|applause|instrumental)\)|credits?:.*)$/i.test(
        before.trim()
      )
    )
      add(before, 'Possible non-lyric caption', 'capture artifact')
    else if (
      /^(?:come on[, ]+church|let me hear you|everybody sing|one[, ]+two[, ]+three)[.!?,\s]*$/i.test(
        before.trim()
      )
    )
      add(before, 'Possible leader cue', 'spoken cue')
    const words = before.split(/\s+/).map(lyricWord)
    if (words.length >= 3 && !refs.includes(before)) {
      const candidates = refs.filter((ref) => {
        const target = ref.split(/\s+/).map(lyricWord)
        if (Math.abs(words.length - target.length) > 1) return false
        let i = 0
        while (i < Math.min(words.length, target.length) && words[i] === target[i]) i++
        const a = words.slice(i + (words.length >= target.length ? 1 : 0)),
          b = target.slice(i + (target.length >= words.length ? 1 : 0))
        return (
          (i === words.length && i === target.length) ||
          (a.length === b.length && a.every((w, j) => w === b[j]))
        )
      })
      if (new Set(candidates).size === 1)
        add(candidates[0], 'Compare with selected reference', 'possible mishearing')
    }
  }
  return result
}

/** Ordered exact matches between a short ASR segment and independently timed words. */
export function alignTimedWords(
  text: string,
  observed: { text: string; startMs: number }[]
): TimedWord[] {
  const words = text.trim().split(/\s+/).map(lyricWord)
  if (words.length > 300 || observed.length > 400) return []
  const width = observed.length + 1,
    scores = new Uint16Array((words.length + 1) * width)
  for (let i = words.length - 1; i >= 0; i--)
    for (let j = observed.length - 1; j >= 0; j--) {
      const k = i * width + j
      scores[k] =
        words[i] && words[i] === lyricWord(observed[j].text)
          ? 1 + scores[k + width + 1]
          : Math.max(scores[k + 1], scores[k + width])
    }
  const result: TimedWord[] = []
  let i = 0,
    j = 0
  while (i < words.length && j < observed.length) {
    if (words[i] && words[i] === lyricWord(observed[j].text)) {
      result.push({ ...observed[j], index: i })
      i++
      j++
    } else if (scores[(i + 1) * width + j] >= scores[i * width + j + 1]) i++
    else j++
  }
  return result
}

/** The last stressed vowel and following sounds in the CMU pronunciation. */
export function rhymeEnding(
  word: string,
  pronunciations: Readonly<Record<string, string>>
): string {
  const value = pronunciations[lyricWord(word)]
  if (typeof value !== 'string') return ''
  const sounds = value.split(' ')
  for (let i = sounds.length - 1; i >= 0; i--) {
    if (/[12]$/.test(sounds[i])) return sounds.slice(i).join(' ').replace(/[012]/g, '')
  }
  return ''
}

export function phraseLines(
  text: string,
  cues: CaptionCue[],
  reference: string,
  marker: string,
  pronunciations: Readonly<Record<string, string>> = {}
): string {
  const refLines = reference
    .split('\n')
    .map((line) => line.trim().split(/\s+/).map(lyricWord))
    .filter((words) => words.length >= 2)
  // Reconstruct fragmented captions before scoring breaks. Explicit page breaks stay intact.
  const cueRows = cues.flatMap((c) => c.lines)
  const canJoin =
    cues.every((c) => !c.words?.length) &&
    cues.length > 1 &&
    text === cueRows.join('\n') &&
    cues.every((c) => c.lines.length === 1)
  const combined: string[] = []
  if (canJoin) {
    let passage = ''
    cues.forEach((cue, i) => {
      if (i > 0 && cue.startMs - cues[i - 1].endMs >= 850 && passage) {
        combined.push(passage)
        passage = ''
      }
      passage += (passage ? ' ' : '') + cue.lines[0]
    })
    if (passage) combined.push(passage)
  }
  const blocks = (canJoin ? combined.join('\n') : text).split(/\n\s*\n/),
    out: string[] = []
  let cueCursor = 0
  for (const block of blocks) {
    const phrases: string[] = []
    let previousEnd = ''
    for (const row of block.split('\n')) {
      if (marker.trim() && row.trim() === marker.trim()) {
        phrases.push(row)
        continue
      }
      const words = row.trim().split(/\s+/)
      const cueIndex = cues.findIndex(
        (cue, i) => i >= cueCursor && cue.lines.join(' ').trim() === row.trim()
      )
      const timing = cueIndex < 0 ? undefined : cues[cueIndex].words
      if (cueIndex >= 0) cueCursor = cueIndex + 1
      const pauses = cueIndex < 0 ? [] : (cues[cueIndex].pausesMs ?? [])
      const times = new Map(timing?.map((word) => [word.index, word.startMs]))
      let at = 0
      while (at < words.length) {
        const refs = refLines.filter((line) =>
          line.every((w, j) => w === lyricWord(words[at + j] ?? ''))
        )
        let count = refs.sort((a, b) => b.length - a.length)[0]?.length ?? 0
        if (!count && words.length - at <= 10) {
          count = words.length - at
          for (let end = at + 2; end <= words.length - 2; end++) {
            const start = times.get(end)
            if (start !== undefined && pauses.some((p) => Math.abs(p - start) < 360)) {
              count = end - at
              break
            }
          }
        }
        if (!count) {
          let best = -Infinity
          for (let n = 3; n <= Math.min(11, words.length - at - 2); n++) {
            const end = at + n,
              last = words[end - 1],
              next = words[end]
            const gap =
              times.has(end) && times.has(end - 1) ? times.get(end)! - times.get(end - 1)! : 0
            const endTime = times.get(end)
            const paused = endTime !== undefined && pauses.some((p) => Math.abs(p - endTime) < 360)
            const tail = rhymeEnding(last, pronunciations)
            const score =
              -Math.abs(n - 7) * 0.45 +
              (/[.!?;,:]$/.test(last) ? 4 : 0) +
              (/^(and|but|for|when|we|you|i)$/i.test(next) ? 1.5 : 0) -
              (/^(the|a|an|to|of|my|your|our|and)$/i.test(last) ? 4 : 0) +
              Math.min(3, gap / 500) +
              (paused ? 3 : 0) +
              (tail && tail === previousEnd ? 0.8 : 0)
            if (score > best) {
              best = score
              count = n
            }
          }
        }
        count = Math.max(1, count)
        phrases.push(words.slice(at, at + count).join(' '))
        previousEnd = rhymeEnding(words[at + count - 1], pronunciations)
        at += count
      }
    }
    out.push(phrases.join('\n'))
  }
  return out.join('\n\n')
}
