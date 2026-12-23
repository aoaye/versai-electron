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

/** Match a repeated section by performance order when a punctuation edit
 * splits or joins a shared definition. Otherwise prefer the exact variant. */
export function matchOccurrences(
  current: PersistedSongStructure,
  next: PersistedSongStructure,
  arrangementId: string
): Map<
  PersistedSongStructure['occurrences'][number],
  PersistedSongStructure['occurrences'][number]
> {
  const keys = exactSectionKeys(current, next)
  type Occurrence = PersistedSongStructure['occurrences'][number]
  function groups(structure: PersistedSongStructure): Map<string, Occurrence[]> {
    const hashes = new Map(structure.definitions.map((d) => [d.id, d.contentHash]))
    const grouped = new Map<string, Occurrence[]>()
    for (const occ of [...structure.occurrences].sort((a, b) => a.position - b.position)) {
      if (occ.arrangementId !== arrangementId) continue
      const hash = hashes.get(occ.definitionId)
      if (!hash) continue
      const entries = grouped.get(hash) ?? []
      entries.push(occ)
      grouped.set(hash, entries)
    }
    return grouped
  }
  const previous = groups(current)
  const matched = new Map<Occurrence, Occurrence>()
  for (const [hash, targets] of groups(next)) {
    const sources = previous.get(hash)
    if (!sources) continue
    const variants = (rows: Occurrence[]): number =>
      new Set(rows.map((o) => keys.get(o.definitionId))).size
    const aligned =
      sources.length === targets.length && (variants(sources) === 1 || variants(targets) === 1)
    const available = [...sources]
    targets.forEach((target, i) => {
      const index = aligned
        ? i
        : available.findIndex((o) => keys.get(o.definitionId) === keys.get(target.definitionId))
      if (index < 0) return
      const source = aligned ? sources[i] : available.splice(index, 1)[0]
      matched.set(target, source)
    })
  }
  return matched
}

export function preserveOccurrencePerformance(
  current: PersistedSongStructure,
  next: PersistedSongStructure,
  arrangementId: string | undefined
): void {
  if (!arrangementId || !current.occurrences.some((item) => item.performance)) return
  for (const [target, source] of matchOccurrences(current, next, arrangementId)) {
    if (source.performance) target.performance = { ...source.performance }
  }
}
