import type { PersistedSongStructure } from './types'

/** Keep section annotations on the same lyric and repeat occurrence after a rebuild. */
export function preserveOccurrencePerformance(
  current: PersistedSongStructure,
  next: PersistedSongStructure,
  arrangementId: string | undefined
): void {
  if (!arrangementId || !current.occurrences.some((item) => item.performance)) return
  const oldDefinitions = new Map(
    current.definitions.map((definition) => [definition.id, definition])
  )
  const newDefinitions = new Map(next.definitions.map((definition) => [definition.id, definition]))
  const previous = new Map<string, typeof current.occurrences>()
  for (const occurrence of current.occurrences.filter(
    (item) => item.arrangementId === arrangementId
  )) {
    const hash = oldDefinitions.get(occurrence.definitionId)?.contentHash
    if (!hash) continue
    const matching = previous.get(hash) ?? []
    matching.push(occurrence)
    previous.set(hash, matching)
  }
  for (const matching of previous.values()) matching.sort((a, b) => a.position - b.position)
  for (const occurrence of next.occurrences) {
    const hash = newDefinitions.get(occurrence.definitionId)?.contentHash
    const prior = hash ? previous.get(hash)?.shift() : undefined
    if (prior?.performance) occurrence.performance = { ...prior.performance }
  }
}
