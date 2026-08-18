export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
}

function levenshtein(a: string[], b: string[]): number {
  const rows = a.length + 1
  const cols = b.length + 1
  const dp = Array.from({ length: rows }, () => new Array<number>(cols).fill(0))
  for (let i = 0; i < rows; i++) dp[i][0] = i
  for (let j = 0; j < cols; j++) dp[0][j] = j
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost)
    }
  }
  return dp[a.length][b.length]
}

export function wordErrorRate(reference: string, hypothesis: string): number {
  const ref = tokenize(reference)
  const hyp = tokenize(hypothesis)
  if (ref.length === 0) return hyp.length === 0 ? 0 : 1
  return levenshtein(ref, hyp) / ref.length
}

export function taggedWer(
  hypothesis: string,
  reference: { text: string; scripture: string[]; properNouns: string[] }
): { all: number; scripture: number; properNouns: number } {
  const hypTokens = new Set(tokenize(hypothesis))
  const spanRate = (spans: string[]): number => {
    if (spans.length === 0) return 0
    let errors = 0
    for (const span of spans) {
      const tokens = tokenize(span)
      if (tokens.length === 0) continue
      const missed = tokens.filter((t) => !hypTokens.has(t)).length
      errors += missed / tokens.length
    }
    return errors / spans.length
  }
  return {
    all: wordErrorRate(reference.text, hypothesis),
    scripture: spanRate(reference.scripture),
    properNouns: spanRate(reference.properNouns)
  }
}
