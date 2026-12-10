import { sequenceErrorRate, tokenize } from '../transcribe-spike/src/wer'

export interface CriticalSpan {
  kind: 'scripture' | 'name' | 'number'
  alternatives: string[]
}

export interface EnglishTextScore {
  text: string
  wordError: number
  criticalSpans: Array<{ kind: CriticalSpan['kind']; reference: string; correct: boolean }>
}

export function scoreEnglishText(
  reference: string,
  text: string,
  criticalSpans: CriticalSpan[]
): EnglishTextScore {
  const words = tokenize(text)
  return {
    text,
    wordError: sequenceErrorRate(tokenize(reference), words),
    criticalSpans: scoreCriticalSpans(words, criticalSpans)
  }
}

export function scoreCriticalSpans(
  words: string[],
  criticalSpans: CriticalSpan[]
): EnglishTextScore['criticalSpans'] {
  const phrase = ` ${words.join(' ')} `
  return criticalSpans.map(({ kind, alternatives }) => ({
    kind,
    reference: alternatives[0],
    correct: alternatives.some((span) => phrase.includes(` ${tokenize(span).join(' ')} `))
  }))
}

export function sameWords(before: string, after: string): boolean {
  return tokenize(before).join(' ') === tokenize(after).join(' ')
}
