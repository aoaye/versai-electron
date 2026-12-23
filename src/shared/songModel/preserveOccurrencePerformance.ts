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
    const types = new Map(structure.definitions.map((d) => [d.id, d.type]))
    const grouped = new Map<string, Occurrence[]>()
    for (const occ of [...structure.occurrences].sort((a, b) => a.position - b.position)) {
      if (occ.arrangementId !== arrangementId) continue
      const type = types.get(occ.definitionId)
      if (!type) continue
      const entries = grouped.get(type) ?? []
      entries.push(occ)
      grouped.set(type, entries)
    }
    return grouped
  }
  const hashes = new Map(
    [...current.definitions, ...next.definitions].map((d) => [d.id, d.contentHash])
  )
  const previous = groups(current)
  const matched = new Map<Occurrence, Occurrence>()
  for (const [type, targets] of groups(next)) {
    const sources = previous.get(type)
    if (!sources) continue
    const remaining = new Set(sources)
    function assign(target: Occurrence, source: Occurrence): void {
      remaining.delete(source)
      matched.set(target, source)
    }
    const key = (o: Occurrence): number | undefined => keys.get(o.definitionId)
    // Reserve unchanged repeats first. Match moved exact variants next.
    // Only then pair punctuation edits by their remaining performance order.
    if (sources.length === targets.length) {
      targets.forEach((target, i) => {
        if (key(target) === key(sources[i])) assign(target, sources[i])
      })
    }
    function pairBy(identity: (row: Occurrence) => string | number | undefined): void {
      const byKey = new Map<number | string | undefined, Occurrence[]>()
      for (const source of remaining) {
        const bucket = byKey.get(identity(source)) ?? []
        bucket.push(source)
        byKey.set(identity(source), bucket)
      }
      for (const target of targets) {
        if (matched.has(target)) continue
        const exact = byKey.get(identity(target))?.shift()
        if (exact) assign(target, exact)
      }
    }
    pairBy(key)
    if (sources.length === targets.length) {
      targets.forEach((target, i) => {
        const source = sources[i]
        if (
          !matched.has(target) &&
          remaining.has(source) &&
          hashes.get(source.definitionId) === hashes.get(target.definitionId)
        )
          assign(target, source)
      })
    }
    pairBy((o) => hashes.get(o.definitionId))
    if (sources.length === targets.length) {
      targets.forEach((target, i) => {
        const source = sources[i]
        if (matched.has(target) || !remaining.has(source)) return
        // A lyric rewrite within a retained section keeps its performance cue.
        // Chord remounting independently requires a matching lyric line.
        assign(target, source)
      })
    }
  }
  return new Map([...matched].sort(([a], [b]) => a.position - b.position))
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
