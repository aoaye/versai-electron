/**
 * Hash-embedding stub adapter (VRS-279).
 *
 * Enrols each speaker by storing the last-seen enrolment vector as the
 * template (no aggregation — that lives in `enrollment_agg_stub`). Scoring
 * uses cosine similarity against every template and applies a fixed
 * unknown-reject threshold. This is deliberately a stub: it demonstrates the
 * enrol/score/deleteTemplate contract without any real speaker
 * representation, and always reports **DEFER** regardless of the numbers it
 * happens to produce. The harness relies on the gate evaluator to convert
 * any accidental adapter-reported PASS into BLOCKED.
 *
 * Vectors live in a module-scoped `Map<string, Float32Array>` that never
 * leaves the harness process. `deleteAllTemplates()` is invoked at the end
 * of every harness run and asserted by tests.
 */

import { assertPostServiceOnly } from '../../../../src/shared/speakerRecognition/recognitionProfile'
import { CORPUS_EMBEDDING_DIM, type RecognitionEnrollmentSample } from '../corpus'
import type {
  RecognitionAdapter,
  RecognitionAdapterRuntime,
  RecognitionScoreCandidate,
  RecognitionScoreResult
} from './types'
import { estimateRssBytes } from './types'

const UNKNOWN_THRESHOLD = 0.55

interface StubState {
  templates: Map<string, Float32Array>
  processingMs: number
  audioSecs: number
  disk: number
  trials: number
}

function makeState(): StubState {
  return {
    templates: new Map<string, Float32Array>(),
    processingMs: 0,
    audioSecs: 0,
    disk: 0,
    trials: 0
  }
}

let state: StubState = makeState()

function toFloat32(vec: readonly number[]): Float32Array {
  const out = new Float32Array(CORPUS_EMBEDDING_DIM)
  for (let i = 0; i < CORPUS_EMBEDDING_DIM; i += 1) {
    out[i] = vec[i] ?? 0
  }
  return out
}

function cosine(a: Float32Array, b: Float32Array): number {
  let dot = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < CORPUS_EMBEDDING_DIM; i += 1) {
    dot += a[i]! * b[i]!
    na += a[i]! * a[i]!
    nb += b[i]! * b[i]!
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb)
  return denom > 0 ? dot / denom : 0
}

export const hashEmbeddingStubAdapter: RecognitionAdapter = {
  profileId: 'hash_embedding_stub',
  declaredStatus: 'DEFER',
  declaredUnavailableReason:
    'Deterministic hash-embedding stub over synthetic speaker vectors — not a real speaker representation. Cannot be shipped as an automatic recognition profile.',
  async enroll(speakerId, samples: readonly RecognitionEnrollmentSample[]) {
    assertPostServiceOnly('post_service')
    const t0 = performance.now()
    // Use the last enrolment vector as the template — no aggregation.
    const last = samples[samples.length - 1]
    if (last) {
      state.templates.set(speakerId, toFloat32(last.fingerprint.vector))
    }
    for (const sample of samples) {
      state.audioSecs += sample.fingerprint.durationMs / 1000
    }
    state.disk += 4 * CORPUS_EMBEDDING_DIM // in-memory footprint estimate
    state.processingMs += performance.now() - t0
  },
  async score(sample, options): Promise<RecognitionScoreResult> {
    assertPostServiceOnly('post_service')
    const t0 = performance.now()
    const trial = toFloat32(sample.fingerprint.vector)
    const candidates: RecognitionScoreCandidate[] = []
    for (const speakerId of options.enrolledSpeakerIds) {
      const template = state.templates.get(speakerId)
      if (!template) continue
      const sim = cosine(trial, template)
      // Map cosine ∈ [-1, 1] onto [0, 1] with a soft floor to keep the
      // calibration axis populated.
      const score = Math.max(0, Math.min(1, (sim + 1) / 2))
      candidates.push({ speakerId, score })
    }
    candidates.sort((a, b) => b.score - a.score)
    const topK = candidates.slice(0, Math.max(1, options.topK))
    const best = topK[0]?.score ?? 0
    const unknown = best < UNKNOWN_THRESHOLD
    state.trials += 1
    state.audioSecs += sample.fingerprint.durationMs / 1000
    state.processingMs += performance.now() - t0
    return { unknown, candidates: topK, unknownThreshold: UNKNOWN_THRESHOLD }
  },
  deleteTemplate(speakerId) {
    state.templates.delete(speakerId)
  },
  deleteAllTemplates() {
    state = makeState()
  },
  runtimeSnapshot(): RecognitionAdapterRuntime {
    return {
      processingMs: state.processingMs,
      audioSecs: state.audioSecs,
      rssBytes: estimateRssBytes(
        state.templates.size + state.trials,
        4 * CORPUS_EMBEDDING_DIM + 32
      ),
      diskBytes: state.disk,
      packageDeltaBytes: 0
    }
  },
  templatesEmpty(): boolean {
    return state.templates.size === 0
  }
}
