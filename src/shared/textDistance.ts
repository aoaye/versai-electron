/**
 * Compute Levenshtein edit distance between two strings.
 * When `maxDistance` is provided, returns `maxDistance + 1` as soon as the
 * minimum possible edit distance for a row exceeds `maxDistance`.
 */
export function levenshteinDistance(a: string, b: string, maxDistance?: number): number {
  if (a === b) return 0
  if (a.length === 0) return b.length
  if (b.length === 0) return a.length

  if (maxDistance !== undefined && Math.abs(a.length - b.length) > maxDistance) {
    return maxDistance + 1
  }

  // Keep the shorter string along the columns to minimize memory usage.
  let left = a
  let right = b
  if (left.length < right.length) {
    left = b
    right = a
  }

  const rows = left.length + 1
  const cols = right.length + 1
  const prev = new Array<number>(cols)
  const curr = new Array<number>(cols)
  for (let j = 0; j < cols; j += 1) prev[j] = j

  for (let i = 1; i < rows; i += 1) {
    curr[0] = i
    let rowMin = curr[0]
    const ch = left[i - 1]
    for (let j = 1; j < cols; j += 1) {
      const cost = ch === right[j - 1] ? 0 : 1
      const val = Math.min(prev[j]! + 1, curr[j - 1]! + 1, prev[j - 1]! + cost)
      curr[j] = val
      if (val < rowMin) rowMin = val
    }
    if (maxDistance !== undefined && rowMin > maxDistance) {
      return maxDistance + 1
    }
    for (let j = 0; j < cols; j += 1) prev[j] = curr[j]!
  }

  return prev[right.length]!
}
