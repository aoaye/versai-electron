/**
 * Deterministic JSON for signing (sorted object keys; arrays preserve order).
 * Pure — no Node crypto. Safe for renderer and shared barrels.
 */

/** Deterministic JSON for signing (sorted object keys; arrays preserve order). */
export function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalizeJson(v)).join(',')}]`
  }
  const obj = value as Record<string, unknown>
  const keys = Object.keys(obj).sort()
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJson(obj[k])}`).join(',')}}`
}
