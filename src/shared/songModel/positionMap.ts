import diff from 'fast-diff'

/** Relocate an existing offset using text on either side of the edit. */
export function positionMap(original: string, updated: string): Int32Array {
  const map = new Int32Array(original.length + 1)
  let from = 0,
    to = 0
  for (const [operation, text] of diff(original, updated)) {
    if (operation === 1) {
      to += text.length
      map[from] = to
      continue
    }
    for (let i = 0; i < text.length; i++) {
      map[from++] = to
      if (operation === 0) to++
    }
    map[from] = to
  }
  return map
}
