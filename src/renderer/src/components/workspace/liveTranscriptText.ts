const MAX_COMMITTED_LINES = 8

/** Last committed sentences/lines for the operator glance view. */
export function recentCommittedLines(committedText: string, max = MAX_COMMITTED_LINES): string[] {
  const trimmed = committedText.trim()
  if (!trimmed) return []
  const byNewline = trimmed
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (byNewline.length > 1) return byNewline.slice(-max)
  const sentences = trimmed
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean)
  return (sentences.length > 0 ? sentences : [trimmed]).slice(-max)
}
