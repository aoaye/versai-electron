/**
 * Source span helpers for structure-conservation validators (VRS-209).
 */

import { hashStringFnv1a } from '../textMeasurement/generatedPageHash'

export interface SourceAtom {
  id: string
  text: string
}

export interface SourceDocument {
  atoms: SourceAtom[]
  hash: string
}

export function hashSourceDocument(atoms: SourceAtom[]): string {
  const payload = atoms.map((a) => `${a.id}\u001f${a.text}`).join('\u001e')
  return hashStringFnv1a(payload)
}

export function buildSourceDocument(atoms: SourceAtom[]): SourceDocument {
  return { atoms, hash: hashSourceDocument(atoms) }
}

const atomMap = (atoms: SourceAtom[]): Map<string, SourceAtom> =>
  new Map(atoms.map((a) => [a.id, a]))

export function orderedTextsFromSpanIds(
  atoms: SourceAtom[],
  spanIds: string[]
): { ok: true; text: string } | { ok: false; error: string } {
  const map = atomMap(atoms)
  const parts: string[] = []
  for (const id of spanIds) {
    const atom = map.get(id)
    if (!atom) return { ok: false, error: `Unknown source span: ${id}` }
    parts.push(atom.text)
  }
  return { ok: true, text: parts.join('') }
}

export function validateSpanCoverage(
  atoms: SourceAtom[],
  usedSpanIds: string[],
  options?: { allowDuplicates?: boolean }
): string[] {
  const errors: string[] = []
  const known = new Set(atoms.map((a) => a.id))
  const seen = new Set<string>()
  for (const id of usedSpanIds) {
    if (!known.has(id)) errors.push(`Unknown source span: ${id}`)
    if (!options?.allowDuplicates && seen.has(id)) errors.push(`Duplicate source span: ${id}`)
    seen.add(id)
  }
  if (!options?.allowDuplicates && seen.size !== atoms.length) {
    errors.push(
      `Expected ${atoms.length} unique spans, got ${seen.size} (${atoms.length - seen.size} missing)`
    )
  }
  return errors
}

export function validateMonotonicSpanOrder(atoms: SourceAtom[], spanIds: string[]): string[] {
  const index = new Map(atoms.map((a, i) => [a.id, i]))
  const errors: string[] = []
  let last = -1
  for (const id of spanIds) {
    const pos = index.get(id)
    if (pos === undefined) continue
    if (pos < last) errors.push(`Span order violated at ${id}`)
    last = pos
  }
  return errors
}
