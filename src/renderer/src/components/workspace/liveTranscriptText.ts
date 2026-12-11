import { segmentSentences, segmentGraphemes } from '../../../../shared/textSegmenter'

const MAX_COMMITTED_LINES = 8
const MAX_LINE_CHARS = 88

function wrapLongSentence(sentence: string): string[] {
  if (sentence.length <= MAX_LINE_CHARS) return [sentence]
  const words = sentence.split(/\s+/).filter(Boolean)
  const chunks: string[] = []
  let current = ''
  for (const word of words) {
    if (word.length > MAX_LINE_CHARS) {
      if (current) chunks.push(current)
      current = ''
      for (const { segment } of segmentGraphemes(word)) {
        if (current && current.length + segment.length > MAX_LINE_CHARS) {
          chunks.push(current)
          current = ''
        }
        current += segment
      }
      continue
    }
    const next = current ? `${current} ${word}` : word
    if (next.length > MAX_LINE_CHARS && current) {
      chunks.push(current)
      current = word
    } else {
      current = next
    }
  }
  if (current) chunks.push(current)
  return chunks
}

/** Last committed sentences/lines for the operator glance view (capped to 8 compact visual lines). */
export function recentCommittedLines(committedText: string, max = MAX_COMMITTED_LINES): string[] {
  const trimmed = committedText.trim()
  if (!trimmed) return []
  const wrapped = trimmed
    .split(/\n+/)
    .flatMap((paragraph) =>
      segmentSentences(paragraph).flatMap(({ segment }) => wrapLongSentence(segment.trim()))
    )
  return wrapped.slice(-max)
}
