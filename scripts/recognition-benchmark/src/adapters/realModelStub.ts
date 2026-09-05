/**
 * Real-model speaker recognition adapter stub (VRS-279).
 *
 * The Electron app does not ship a speaker recognition model. Adding an
 * ECAPA / x-vector / ONNX embedding + PLDA/cosine stack would introduce
 * downloaded-model / packaging risk and requires an independent licence +
 * FAR/FRR/drift/open-set soak ticket (not VRS-279). This adapter always
 * reports UNAVAILABLE. Any test or CLI observing `ok` / `PASS` on this
 * profile is a hard failure.
 */

import { assertPostServiceOnly } from '../../../../src/shared/speakerRecognition/recognitionProfile'
import type { RecognitionAdapter, RecognitionAdapterRuntime, RecognitionScoreResult } from './types'

export const realModelStubAdapter: RecognitionAdapter = {
  profileId: 'real_model_shipped',
  declaredStatus: 'UNAVAILABLE',
  declaredUnavailableReason:
    'No real speaker recognition model is present in the app (ECAPA / x-vector / ONNX). Adding one would introduce downloaded-model packaging risk; a separate ticket is required to prove licence + accuracy + drift + open-set + soak. UNAVAILABLE until then.',
  async enroll() {
    assertPostServiceOnly('post_service')
    // no-op — UNAVAILABLE profiles must never persist a template.
  },
  async score(): Promise<RecognitionScoreResult> {
    assertPostServiceOnly('post_service')
    return { unknown: true, candidates: [], unknownThreshold: 1 }
  },
  deleteTemplate() {
    // no-op — nothing to delete.
  },
  deleteAllTemplates() {
    // no-op — nothing to delete.
  },
  runtimeSnapshot(): RecognitionAdapterRuntime {
    return {
      processingMs: 0,
      audioSecs: 0,
      rssBytes: 0,
      diskBytes: 0,
      packageDeltaBytes: 0
    }
  },
  templatesEmpty(): boolean {
    return true
  }
}
