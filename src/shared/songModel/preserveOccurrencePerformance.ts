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
  const lines = new Map<string, Set<string>>()
  for (const line of [...current.lines, ...next.lines]) {
    if (!line.matchingText) continue
    const values = lines.get(line.definitionId) ?? new Set<string>()
    lines.set(line.definitionId, values.add(line.matchingText))
  }
  const previous = groups(current)
  const matched = new Map<Occurrence, Occurrence>()
  for (const [type, targets] of groups(next)) {
    const sources = previous.get(type) ?? []
    if (!sources.length) continue
    const remaining = new Set(sources)
    function assign(target: Occurrence, source: Occurrence): void {
      remaining.delete(source)
      matched.set(target, source)
    }
    const key = (o: Occurrence): number | undefined => keys.get(o.definitionId)
    const normalized = (o: Occurrence): string | undefined => hashes.get(o.definitionId)
    // Compare repeats in their own sequence, independent of unrelated
    // sections inserted before, between or after them.
    function byHash(rows: Occurrence[]): Map<string | undefined, Occurrence[]> {
      const result = new Map<string | undefined, Occurrence[]>()
      for (const row of rows) {
        const bucket = result.get(normalized(row)) ?? []
        bucket.push(row)
        result.set(normalized(row), bucket)
      }
      return result
    }
    const original = byHash(sources)
    for (const [hash, rows] of byHash(targets)) {
      const prior = original.get(hash)
      if (!prior || prior.length !== rows.length) continue
      rows.forEach((row, i) => {
        if (key(row) === key(prior[i])) assign(row, prior[i])
      })
    }
    function pairBy(identity: (row: Occurrence) => string | number | undefined): void {
      // Appending a new section must not change any earlier repeat's identity.
      targets.forEach((target, i) => {
        const source = sources[i]
        if (
          source &&
          remaining.has(source) &&
          !matched.has(target) &&
          identity(target) === identity(source)
        )
          assign(target, source)
      })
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
    pairBy(normalized)
    // Anchor wording changes to shared lines before positional fallback.
    const shared = (source: Occurrence, target: Occurrence): boolean => {
      const original = lines.get(source.definitionId)
      return [...(lines.get(target.definitionId) ?? [])].some((value) => original?.has(value))
    }
    const unmatched = targets.filter((t) => !matched.has(t))
    for (const target of unmatched) {
      const candidates = [...remaining].filter((source) => shared(source, target))
      if (candidates.length !== 1) continue
      const [source] = candidates
      if (unmatched.some((other) => other !== target && shared(source, other))) continue
      assign(target, source)
    }
    targets.forEach((target, i) => {
      const source = sources[i]
      if (!source || matched.has(target) || !remaining.has(source)) return
      if (sources.length === targets.length || shared(source, target)) assign(target, source)
    })
  }
  // The text of identical source occurrences cannot distinguish their cues.
  // Once destinations are known, keep each shared definition in performance order.
  const ordered = [...matched].sort(([a], [b]) => a.position - b.position)
  const split = new Set<string>()
  const repeats = new Map<string, Occurrence[]>()
  for (const [target, source] of ordered) {
    if (hashes.get(target.definitionId) !== hashes.get(source.definitionId))
      split.add(source.definitionId)
    const group = repeats.get(source.definitionId) ?? []
    group.push(source)
    repeats.set(source.definitionId, group)
  }
  for (const group of repeats.values()) group.sort((a, b) => b.position - a.position)
  return new Map(
    ordered.map(([target, source]) => [
      target,
      split.has(source.definitionId) ? repeats.get(source.definitionId)!.pop()! : source
    ])
  )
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
