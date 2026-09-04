/**
 * Real-model diarization adapter stub (VRS-275).
 *
 * The Electron app does not ship a speaker diarization model. Adding a
 * pyannote-style / ONNX embedding + clustering stack would introduce
 * downloaded-model / packaging risk and requires an independent licence +
 * accuracy soak ticket (not VRS-275). This adapter always reports UNAVAILABLE.
 * Any test or CLI observing `ok` / `PASS` on this profile is a hard failure.
 */

import { assertPostServiceOnly } from '../../../../src/shared/speakerDiarization/diarizationProfile'
import type { DiarizationAdapter, DiarizationAdapterRunResult } from './types'

export const realModelStubAdapter: DiarizationAdapter = {
  profileId: 'real_model_shipped',
  async run() {
    assertPostServiceOnly('post_service')
    const result: DiarizationAdapterRunResult = {
      profileId: 'real_model_shipped',
      status: 'UNAVAILABLE',
      unavailableReason:
        'No real diarization model is present in the app (pyannote / ONNX embedding + clustering). Adding one would introduce downloaded-model packaging risk; a separate ticket is required to prove licence + accuracy + soak. UNAVAILABLE until then.'
    }
    return result
  }
}
