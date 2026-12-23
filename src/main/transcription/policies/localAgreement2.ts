import type { HypothesisKind } from '../../../shared/transcription'
import type { StabilizationPolicyId } from '../../../shared/transcriptStabilization'
import {
  longestCommonWordPrefix,
  normalizeEnglish,
  tokenizeWords,
  type NormalizeEnglishOptions
} from '../normalizeEnglish'

export interface PolicyResult {
  committedText: string
  provisionalTail: string
  skip?: boolean
}

export interface StabilizationPolicy {
  readonly id: StabilizationPolicyId
  ingest(text: string, kind: HypothesisKind, utteranceId?: string): PolicyResult
  reset(): void
}

function joinUtterances(a: string, b: string): string {
  if (!a) return b
  if (!b) return a
  return `${a} ${b}`
}

function tailAfterPrefix(latest: string, prefix: string): string {
  if (!prefix) return latest
  const prefixWords = tokenizeWords(prefix)
  const latestWords = tokenizeWords(latest)
  if (prefixWords.length === 0) return latest
  if (prefixWords.length > latestWords.length) return latest
  for (let i = 0; i < prefixWords.length; i++) {
    if (prefixWords[i]!.toLowerCase() !== latestWords[i]!.toLowerCase()) return latest
  }
  return latestWords.slice(prefixWords.length).join(' ')
}

export function createLocalAgreement2Policy(
  options: NormalizeEnglishOptions = {}
): StabilizationPolicy {
  let frozen = ''
  let previous = ''
  let previousId: string | undefined

  return {
    id: 'local-agreement-2',
    ingest(text, kind, utteranceId) {
      const revising = !!utteranceId && previousId === utteranceId
      previousId = kind === 'final' ? undefined : utteranceId
      const latest = normalizeEnglish(text, options)
      if (!latest && kind === 'final' && utteranceId) {
        previous = ''
        return { committedText: frozen, provisionalTail: '' }
      }
      if (!latest) {
        return { committedText: frozen, provisionalTail: '', skip: true }
      }

      if (kind === 'final') {
        frozen = joinUtterances(frozen, latest)
        previous = ''
        return { committedText: frozen, provisionalTail: '' }
      }

      if (!previous) {
        previous = latest
        return { committedText: frozen, provisionalTail: latest }
      }

      const agreed = longestCommonWordPrefix(previous, latest)
      if (!agreed) {
        // A correction to the same utterance supersedes its earlier partial.
        if (!revising) frozen = joinUtterances(frozen, previous)
        previous = latest
        return { committedText: frozen, provisionalTail: latest }
      }

      previous = latest
      return {
        committedText: joinUtterances(frozen, agreed),
        provisionalTail: tailAfterPrefix(latest, agreed)
      }
    },
    reset() {
      previousId = undefined
      frozen = ''
      previous = ''
    }
  }
}
