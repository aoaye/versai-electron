import { lyricWord } from './lyricReview'
import type { LyricSearchMatch, CaptionCue } from './prepareLyrics'

function words(s: string): string[] {
  return s.split(/\s+/).map(lyricWord).filter(Boolean)
}
function overlap(a: string[], b: string[]): number {
  const set = new Set(a)
  const right = new Set(b)
  let hits = 0
  for (const word of right) if (set.has(word)) hits++
  return (2 * hits) / Math.max(1, set.size + right.size)
}
export function rankLyrics(
  rows: LyricSearchMatch[],
  title: string,
  artist: string,
  evidence: string,
  semantic: number[] = []
): LyricSearchMatch[] {
  const sample = words(evidence.slice(0, 2000))
  const seen = new Set<string>()
  return rows
    .map((item, i) => ({
      item,
      score:
        4 * overlap(words(title), words(item.title)) +
        2 * overlap(words(artist), words(item.artist)) +
        3 * overlap(sample, words(item.text.slice(0, 3000))) +
        (semantic[i] ?? 0)
    }))
    .sort((a, b) => b.score - a.score)
    .flatMap(({ item }) => {
      const signature = words(item.text).join(' ')
      if (!signature || seen.has(signature)) return []
      seen.add(signature)
      return [item]
    })
    .slice(0, 12)
}

// Allow jumps and repeated choruses. Only propose a unique, well-supported line.
export function compareCues(
  cues: CaptionCue[],
  reference: string
): { time: number; heard: string; candidate: string }[] {
  const lines = [
    ...new Set(
      reference
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
    )
  ].slice(0, 400)
  const index = lines.map((line) => ({ line, tokens: words(line) }))
  return cues.slice(0, 600).flatMap((cue) =>
    cue.lines.flatMap((heard) => {
      const query = words(heard)
      if (query.length < 4 || query.length > 40) return []
      let best = 0,
        second = 0,
        candidate = ''
      for (const { line, tokens } of index) {
        if (Math.abs(tokens.length - query.length) > 1) continue
        const score = overlap(query, tokens)
        if (score > best) {
          second = best
          best = score
          candidate = line
        } else second = Math.max(second, score)
      }
      if (best < 0.72 || best - second < 0.12 || words(candidate).join(' ') === query.join(' '))
        return []
      return [{ time: cue.startMs, heard, candidate }]
    })
  )
}
