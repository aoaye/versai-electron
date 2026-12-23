import type { PersistedSongStructure } from './types'

export function exactSectionKeys(...structures: PersistedSongStructure[]): Map<string, number> {
  const keys = new Map<string, number>()
  const signatures = new Map<string, number>()
  for (const structure of structures) {
    const lines = new Map<string, string[]>()
    for (const line of structure.lines) {
      const content = lines.get(line.definitionId) ?? []
      content[line.ordinal] = line.displayText
      lines.set(line.definitionId, content)
    }
    for (const def of structure.definitions) {
      const signature = JSON.stringify([def.type, lines.get(def.id)])
      if (!signatures.has(signature)) signatures.set(signature, signatures.size)
      keys.set(def.id, signatures.get(signature)!)
    }
  }
  return keys
}

/** Keep section annotations on the same lyric and repeat occurrence after a rebuild. */
export function preserveOccurrencePerformance(
  current: PersistedSongStructure,
  next: PersistedSongStructure,
  arrangementId: string | undefined
): void {
  if (!arrangementId || !current.occurrences.some((item) => item.performance)) return
  const keys = exactSectionKeys(current, next)
  // Permit punctuation corrections only when each side has a unique definition.
  const ambiguous = new Set<string>()
  const definitions = new Map<string, string>()
  for (const structure of [current, next]) {
    const seen = new Set<string>()
    for (const def of structure.definitions) {
      if (seen.has(def.contentHash)) ambiguous.add(def.contentHash)
      seen.add(def.contentHash)
      definitions.set(def.id, def.contentHash)
    }
  }
  function identity(id: string): string | number | undefined {
    const hash = definitions.get(id)
    return hash && ambiguous.has(hash) ? keys.get(id) : hash
  }
  const previous = new Map<string | number, typeof current.occurrences>()
  for (const occurrence of current.occurrences.filter(
    (item) => item.arrangementId === arrangementId
  )) {
    const hash = identity(occurrence.definitionId)
    if (hash === undefined) continue
    const matching = previous.get(hash) ?? []
    matching.push(occurrence)
    previous.set(hash, matching)
  }
  for (const matching of previous.values()) matching.sort((a, b) => a.position - b.position)
  for (const occurrence of next.occurrences) {
    const hash = identity(occurrence.definitionId)
    const prior = hash !== undefined ? previous.get(hash)?.shift() : undefined
    if (prior?.performance) occurrence.performance = { ...prior.performance }
  }
}
