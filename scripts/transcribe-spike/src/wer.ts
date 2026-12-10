import type { ContextAbMetrics, TaggedReference, WerBreakdown } from './schema'
import { emptyWerBreakdown } from './schema'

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
  return sequenceErrorRate(ref, hyp)
}

export function sequenceErrorRate(reference: string[], hypothesis: string[]): number {
  if (reference.length === 0) return hypothesis.length === 0 ? 0 : 1
  return levenshtein(reference, hypothesis) / reference.length
}

function spanRate(hypothesisTokens: Set<string>, spans: string[] | undefined): number {
  if (!spans || spans.length === 0) return 0
  let errors = 0
  let counted = 0
  for (const span of spans) {
    const tokens = tokenize(span)
    if (tokens.length === 0) continue
    counted += 1
    const missed = tokens.filter((t) => !hypothesisTokens.has(t)).length
    errors += missed / tokens.length
  }
  return counted === 0 ? 0 : errors / counted
}

export function taggedWer(hypothesis: string, reference: TaggedReference): WerBreakdown {
  const hypTokens = new Set(tokenize(hypothesis))
  return {
    all: wordErrorRate(reference.text, hypothesis),
    scripture: spanRate(hypTokens, reference.scripture),
    properNouns: spanRate(hypTokens, reference.properNouns),
    sungLyrics: spanRate(hypTokens, reference.sungLyrics),
    singingWithBgm: spanRate(hypTokens, reference.singingWithBgm),
    adLibs: spanRate(hypTokens, reference.adLibs),
    spokenToSung: spanRate(hypTokens, reference.spokenToSung)
  }
}

/** Tokens from scripture, names, and worship tags that context is allowed to recover. */
export function recoverableTerms(reference: TaggedReference): string[] {
  const spans = [
    ...reference.scripture,
    ...reference.properNouns,
    ...(reference.sungLyrics ?? []),
    ...(reference.singingWithBgm ?? []),
    ...(reference.adLibs ?? []),
    ...(reference.spokenToSung ?? [])
  ]
  return [...new Set(spans.flatMap((span) => tokenize(span)))]
}

export function compareContextAb(
  reference: TaggedReference,
  withoutHypothesis: string,
  withHypothesis: string,
  contextPrompt: string
): ContextAbMetrics {
  const without = new Set(tokenize(withoutHypothesis))
  const withTok = new Set(tokenize(withHypothesis))
  const context = new Set(tokenize(contextPrompt))
  const refTok = new Set(tokenize(reference.text))
  const recovered = recoverableTerms(reference).filter((t) => !without.has(t) && withTok.has(t))
  const falseInsertions = [...context].filter((t) => withTok.has(t) && !refTok.has(t))
  return { recovered, falseInsertions }
}

export function werOrEmpty(hypothesis: string, reference: TaggedReference | null): WerBreakdown {
  return reference ? taggedWer(hypothesis, reference) : emptyWerBreakdown()
}
