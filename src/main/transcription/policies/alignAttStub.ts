import { normalizeEnglish } from '../normalizeEnglish'
import type { StabilizationPolicy } from './localAgreement2'

/**
 * AlignAtt was not selected for v1 (VRS-134 → Moonshine windowed decode).
 * Stub: keep text provisional until `final`, then freeze it and start a new tail.
 */
export function createAlignAttStubPolicy(): StabilizationPolicy {
  let frozen = ''

  return {
    id: 'alignatt',
    ingest(text, kind) {
      const latest = normalizeEnglish(text)
      if (!latest) {
        return { committedText: frozen, provisionalTail: '', skip: true }
      }
      if (kind === 'final') {
        frozen = frozen ? `${frozen} ${latest}` : latest
        return { committedText: frozen, provisionalTail: '' }
      }
      return { committedText: frozen, provisionalTail: latest }
    },
    reset() {
      frozen = ''
    }
  }
}
