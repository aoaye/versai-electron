/**
 * Enrolment aggregation stub adapter (VRS-279).
 *
 * Builds each template as the L2-normalised centroid of the enrolment
 * samples. Scoring is cosine against the centroid, same as
 * `hashEmbeddingStub`. This adapter exists to demonstrate the aggregation
 * shape and to prove that stronger enrolment does not by itself justify
 * shipping recognition — same DEFER honesty rule applies.
 *
 * As with the hash stub, templates live in a module-scoped map that never
 * leaves the harness process; `deleteAllTemplates` is invoked at end of run
 * and asserted by tests.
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

const UNKNOWN_THRESHOLD = 0.6

interface AggState {
  templates: Map<string, Float32Array>
  processingMs: number
  audioSecs: number
  disk: number
  trials: number
}

function makeState(): AggState {
  return {
    templates: new Map<string, Float32Array>(),
    processingMs: 0,
    audioSecs: 0,
    disk: 0,
    trials: 0
  }
}

let state: AggState = makeState()

function centroid(samples: readonly RecognitionEnrollmentSample[]): Float32Array | null {
  if (samples.length === 0) return null
  const out = new Float32Array(CORPUS_EMBEDDING_DIM)
  for (const s of samples) {
    for (let i = 0; i < CORPUS_EMBEDDING_DIM; i += 1) {
      out[i]! += s.fingerprint.vector[i] ?? 0
    }
  }
  for (let i = 0; i < CORPUS_EMBEDDING_DIM; i += 1) out[i]! /= samples.length
  // L2 normalise
  let norm = 0
  for (let i = 0; i < CORPUS_EMBEDDING_DIM; i += 1) norm += out[i]! * out[i]!
  const scale = norm > 0 ? 1 / Math.sqrt(norm) : 1
  for (let i = 0; i < CORPUS_EMBEDDING_DIM; i += 1) out[i]! *= scale
  return out
}

function cosine(a: Float32Array, b: readonly number[]): number {
  let dot = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < CORPUS_EMBEDDING_DIM; i += 1) {
    const av = a[i]!
    const bv = b[i] ?? 0
    dot += av * bv
    na += av * av
    nb += bv * bv
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb)
  return denom > 0 ? dot / denom : 0
}

export const enrollmentAggStubAdapter: RecognitionAdapter = {
  profileId: 'enrollment_agg_stub',
  declaredStatus: 'DEFER',
  declaredUnavailableReason:
    'Aggregated hash-embedding centroid stub. Same limitation as the hash stub: no real speaker embedding + no drift / open-set evidence. DEFER until a real model + soak ticket exists.',
  async enroll(speakerId, samples: readonly RecognitionEnrollmentSample[]) {
    assertPostServiceOnly('post_service')
    const t0 = performance.now()
    const template = centroid(samples)
    if (template) {
      state.templates.set(speakerId, template)
    }
    for (const sample of samples) {
      state.audioSecs += sample.fingerprint.durationMs / 1000
    }
    state.disk += 4 * CORPUS_EMBEDDING_DIM
    state.processingMs += performance.now() - t0
  },
  async score(sample, options): Promise<RecognitionScoreResult> {
    assertPostServiceOnly('post_service')
    const t0 = performance.now()
    const candidates: RecognitionScoreCandidate[] = []
    for (const speakerId of options.enrolledSpeakerIds) {
      const template = state.templates.get(speakerId)
      if (!template) continue
      const sim = cosine(template, sample.fingerprint.vector)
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
