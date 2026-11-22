const MAX_COMMITTED_LINES = 8
const MAX_LINE_CHARS = 88

function wrapLongSentence(sentence: string): string[] {
  if (sentence.length <= MAX_LINE_CHARS) return [sentence]
  const words = sentence.split(/\s+/).filter(Boolean)
  const chunks: string[] = []
  let current = ''
  for (const word of words) {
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
  const byNewline = trimmed
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
  const rawUnits =
    byNewline.length > 1
      ? byNewline
      : trimmed
          .split(/(?<=[.!?])\s+/)
          .map((sentence) => sentence.trim())
          .filter(Boolean)
  const units = rawUnits.length > 0 ? rawUnits : [trimmed]
  const wrapped = units.flatMap((unit) => wrapLongSentence(unit))
  return wrapped.slice(-max)
}
