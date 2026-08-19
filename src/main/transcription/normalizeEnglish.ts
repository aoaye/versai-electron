const FILLER = /\b(um+|uh+|er+|ah+|hmm+)\b/gi

export interface NormalizeEnglishOptions {
  stripFillers?: boolean
}

export function tokenizeWords(text: string): string[] {
  return text.split(/\s+/).filter((w) => w.length > 0)
}

export function normalizeEnglish(text: string, options: NormalizeEnglishOptions = {}): string {
  let next = text.replace(/\s+/g, ' ').trim()
  if (options.stripFillers) {
    next = next.replace(FILLER, ' ').replace(/\s+/g, ' ').trim()
  }
  return next
}

export function longestCommonWordPrefix(a: string, b: string): string {
  const left = tokenizeWords(a)
  const right = tokenizeWords(b)
  const out: string[] = []
  const n = Math.min(left.length, right.length)
  for (let i = 0; i < n; i++) {
    if (left[i]!.toLowerCase() !== right[i]!.toLowerCase()) break
    out.push(left[i]!)
  }
  return out.join(' ')
}

export function capitalizeEnglish(text: string): string {
  if (text.length === 0) return text
  return text.charAt(0).toUpperCase() + text.slice(1)
}
