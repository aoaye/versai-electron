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
  // The tracking hash flattens line breaks. Retain the shape of the
  // performed lines when resolving cues for otherwise similar sections.
  const hashes = new Map<string, string>()
  const rows = new Map<string, string[]>()
  for (const line of [...current.lines, ...next.lines]) {
    if (!line.displayText.trim()) continue
    const values = rows.get(line.definitionId) ?? []
    values[line.ordinal] = line.matchingText
    rows.set(line.definitionId, values)
  }
  for (const def of [...current.definitions, ...next.definitions]) {
    hashes.set(def.id, JSON.stringify([def.type, rows.get(def.id)?.filter((v) => v !== undefined)]))
  }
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
    const exact = new Map<number | undefined, Occurrence[]>()
    for (const source of remaining) {
      const bucket = exact.get(key(source)) ?? []
      bucket.push(source)
      exact.set(key(source), bucket)
    }
    for (const target of targets) {
      if (matched.has(target)) continue
      const source = exact.get(key(target))?.shift()
      if (source) assign(target, source)
    }
    // A changed number of unmatched variants makes attribution ambiguous.
    // Keep those destinations out of the subsequent shared-line fallback.
    const residual = byHash([...remaining])
    const ambiguous = new Set<Occurrence>()
    for (const [hash, rows] of byHash(targets.filter((row) => !matched.has(row)))) {
      const prior = residual.get(hash)
      if (!prior) continue
      if (prior.length !== rows.length) {
        for (const row of rows) ambiguous.add(row)
        continue
      }
      rows.forEach((row, i) => assign(row, prior[i]))
    }
    // Anchor wording changes to distinguishing lines.
    const unmatched = targets.filter((t) => !matched.has(t) && !ambiguous.has(t))
    // Identical repeats form a single candidate even when every occurrence
    // was edited. Only resolve whole runs with an unambiguous destination.
    const runs = new Map<string, Occurrence[]>()
    for (const source of remaining) {
      const run = runs.get(source.definitionId) ?? []
      run.push(source)
      runs.set(source.definitionId, run)
    }
    const byLine = new Map<string, Set<string>>()
    for (const id of new Set(sources.map((o) => o.definitionId))) {
      for (const line of lines.get(id) ?? []) {
        const ids = byLine.get(line) ?? new Set<string>()
        byLine.set(line, ids.add(id))
      }
    }
    const related = new Map<string, Occurrence[]>()
    for (const target of unmatched) {
      const ids = new Set<string>()
      for (const line of lines.get(target.definitionId) ?? []) {
        const candidates = byLine.get(line)
        // A refrain shared by several verses says nothing about which verse
        // is being edited. Only use lines unique to one original definition.
        if (candidates?.size === 1) for (const id of candidates) ids.add(id)
      }
      if (ids.size !== 1) continue
      const [id] = ids
      const rows = related.get(id) ?? []
      rows.push(target)
      related.set(id, rows)
    }
    for (const [id, rows] of related) {
      const run = runs.get(id)
      if (!run) continue
      if (run.length === rows.length) rows.forEach((row, i) => assign(row, run[i]))
    }
    // No positional fallback for unrelated replacements. An unmatched
    // annotated occurrence must reach the operator's conflict prompt.
  }
  // The text of identical source occurrences cannot distinguish their cues.
  // Once destinations are known, keep each shared definition in performance order.
  const ordered = [...matched].sort(([a], [b]) => a.position - b.position)
  const split = new Set<string>()
  const distinct = new Map<string, Set<string>>()
  for (const source of current.occurrences) {
    const hash = hashes.get(source.definitionId)!
    const ids = distinct.get(hash) ?? new Set<string>()
    distinct.set(hash, ids.add(source.definitionId))
  }
  const repeats = new Map<string, Occurrence[]>()
  for (const [target, source] of ordered) {
    if (
      distinct.get(hashes.get(source.definitionId)!)?.size === 1 ||
      hashes.get(target.definitionId) !== hashes.get(source.definitionId)
    )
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
  const matched = matchOccurrences(current, next, arrangementId)
  const originalCount = new Map<string, number>()
  const mappedCount = new Map<string, number>()
  const linked = new Map<string, Set<string>>()
  for (const source of current.occurrences) {
    if (source.arrangementId !== arrangementId) continue
    originalCount.set(source.definitionId, (originalCount.get(source.definitionId) ?? 0) + 1)
  }
  for (const [target, source] of matched) {
    mappedCount.set(source.definitionId, (mappedCount.get(source.definitionId) ?? 0) + 1)
    const ids = linked.get(source.definitionId) ?? new Set<string>()
    linked.set(source.definitionId, ids.add(target.definitionId))
  }
  for (const [target, source] of matched) {
    if (!source.performance) continue
    // A changed repeat count makes an occurrence-only cue ambiguous. Leave
    // it unmatched so the bulk editor asks before removing that annotation.
    const id = source.definitionId
    if (originalCount.get(id) !== mappedCount.get(id)) continue
    if (
      next.occurrences.some(
        (o) =>
          o.arrangementId === arrangementId &&
          !matched.has(o) &&
          linked.get(id)?.has(o.definitionId)
      )
    )
      continue
    target.performance = { ...source.performance }
  }
}
