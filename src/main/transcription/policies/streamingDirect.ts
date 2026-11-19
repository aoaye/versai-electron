import type { HypothesisKind } from '../../../shared/transcription'
import type { PolicyResult, StabilizationPolicy } from './localAgreement2'

/**
 * Direct streaming stabilization for causal transducer ASR (`sherpa-onnx` Zipformer).
 * Appends `final` segments into `committedText` and exposes `partial` text
 * immediately as `provisionalTail` without multi-hop LocalAgreement lag.
 */
export function createStreamingDirectPolicy(): StabilizationPolicy {
  let committedText = ''
  let lastPartial = ''

  return {
    id: 'streaming-direct',
    reset(): void {
      committedText = ''
      lastPartial = ''
    },
    ingest(text: string, kind: HypothesisKind): PolicyResult {
      const cleaned = text.trim()
      if (kind === 'partial') {
        if (!cleaned || cleaned === lastPartial) {
          return { committedText, provisionalTail: lastPartial, skip: cleaned === lastPartial }
        }
        lastPartial = cleaned
        return { committedText, provisionalTail: cleaned, skip: false }
      }

      lastPartial = ''
      if (!cleaned) {
        return { committedText, provisionalTail: '', skip: true }
      }
      committedText = committedText ? `${committedText} ${cleaned}` : cleaned
      return { committedText, provisionalTail: '', skip: false }
    }
  }
}
