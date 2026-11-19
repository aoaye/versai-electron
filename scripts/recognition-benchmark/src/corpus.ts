/**
 * Synthetic post-service speaker recognition corpus (VRS-279).
 *
 * The corpus is entirely procedural: speaker ids, enrolment samples, trial
 * samples, and condition dimensions are generated deterministically from
 * seeds. No copyrighted audio is downloaded, no network is touched, no real
 * voices are used. Each sample is a fixed-length pseudo-embedding
 * (Float32Array) intended only to exercise the adapter contract shape. It is
 * not a real biometric representation and is never persisted.
 *
 * The corpus keeps enrolment samples strictly separate from trial samples so
 * the harness can compute honest FAR/FRR/EER/top-k/open-set metrics without
 * peeking at the enrolment cache. Unknown-speaker samples (open-set) live in
 * a dedicated bucket and are keyed under a `null` speaker id.
 */

import { createHash } from 'node:crypto'
import type {
  SpeakerRecognitionBreakdownDimensions,
  SpeakerRecognitionLanguageCondition,
  SpeakerRecognitionMicCondition,
  SpeakerRecognitionNoiseCondition,
  SpeakerRecognitionRoomCondition,
  SpeakerRecognitionSessionAgeCondition
} from '../../../tests/harnesses/speakerRecognition/recognitionGates/types'

/** Pseudo-embedding dimensionality for the synthetic corpus. */
export const CORPUS_EMBEDDING_DIM = 32

export interface RecognitionSampleFingerprint {
  /**
   * Deterministic float vector representing the sample. Not a biometric
   * representation — the harness must not persist this beyond a single run.
   */
  readonly vector: readonly number[]
  /** Approximate sample duration in ms (used for latency-per-audio-second math). */
  readonly durationMs: number
}

export interface RecognitionEnrollmentSample {
  readonly id: string
  readonly speakerId: string
  readonly session: SpeakerRecognitionSessionAgeCondition
  readonly fingerprint: RecognitionSampleFingerprint
}

export interface RecognitionTrialSample {
  readonly id: string
  /** Ground truth speaker id, or `null` for open-set unknown trials. */
  readonly speakerId: string | null
  readonly dimensions: SpeakerRecognitionBreakdownDimensions
  readonly fingerprint: RecognitionSampleFingerprint
}

export interface RecognitionSyntheticCorpus {
  readonly version: 1
  readonly evidenceDesignation: 'synthetic-regression-only'
  readonly embeddingDim: number
  readonly enrolledSpeakers: readonly string[]
  readonly unknownSpeakers: readonly string[]
  readonly enrollment: readonly RecognitionEnrollmentSample[]
  readonly trials: readonly RecognitionTrialSample[]
  readonly totalAudioMs: number
  readonly fingerprint: string
}

const MICS: readonly SpeakerRecognitionMicCondition[] = ['lav', 'floor', 'phone', 'lapel']
const ROOMS: readonly SpeakerRecognitionRoomCondition[] = ['dry', 'reverb']
const NOISES: readonly SpeakerRecognitionNoiseCondition[] = ['quiet', 'noisy']
const AGES: readonly SpeakerRecognitionSessionAgeCondition[] = [
  'sameSession',
  'nextDay',
  'nextMonth'
]
const LANGS: readonly SpeakerRecognitionLanguageCondition[] = [
  'english',
  'nonEnglish',
  'codeSwitch'
]

function fingerprintPayload(payload: unknown): string {
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 16)
}

/** Deterministic pseudo-random in [0, 1) from a seed string. */
function seededRandom(seed: string): () => number {
  let state = 0
  for (let i = 0; i < seed.length; i += 1) {
    state = (state * 31 + seed.charCodeAt(i)) >>> 0
  }
  return () => {
    // xorshift32
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    state >>>= 0
    return state / 0xffffffff
  }
}

/**
 * Base speaker vector: deterministic Gaussian-ish sample derived from the
 * speaker id, projected onto the unit sphere. Different speakers land far
 * apart so the harness can measure separability without a real model.
 */
function baseSpeakerVector(speakerId: string): number[] {
  const rand = seededRandom(`base:${speakerId}`)
  const vec = new Array<number>(CORPUS_EMBEDDING_DIM)
  let norm = 0
  for (let i = 0; i < CORPUS_EMBEDDING_DIM; i += 1) {
    // Box-Muller-lite: sum two uniforms → approximately triangular; enough
    // for a controlled synthetic separability that is not too easy.
    const u1 = rand()
    const u2 = rand()
    const v = u1 - u2
    vec[i] = v
    norm += v * v
  }
  const scale = norm > 0 ? 1 / Math.sqrt(norm) : 1
  for (let i = 0; i < CORPUS_EMBEDDING_DIM; i += 1) vec[i]! *= scale
  return vec
}

interface JitterOptions {
  readonly seed: string
  readonly magnitude: number
}

function jitter(base: readonly number[], opts: JitterOptions): number[] {
  const rand = seededRandom(opts.seed)
  const vec = new Array<number>(CORPUS_EMBEDDING_DIM)
  let norm = 0
  for (let i = 0; i < CORPUS_EMBEDDING_DIM; i += 1) {
    const noise = (rand() - 0.5) * 2 * opts.magnitude
    const v = base[i]! + noise
    vec[i] = v
    norm += v * v
  }
  const scale = norm > 0 ? 1 / Math.sqrt(norm) : 1
  for (let i = 0; i < CORPUS_EMBEDDING_DIM; i += 1) vec[i]! *= scale
  return vec
}

function jitterMagnitudeForConditions(dims: SpeakerRecognitionBreakdownDimensions): number {
  // Larger magnitude = harder trial. Manual baseline is not sensitive to
  // this jitter because it uses gold speaker ids, but stubs will see harder
  // trials and produce honest error surfaces.
  let m = 0.05
  if (dims.noise === 'noisy') m += 0.05
  if (dims.room === 'reverb') m += 0.05
  if (dims.mic === 'phone') m += 0.08
  if (dims.sessionAge === 'nextDay') m += 0.05
  if (dims.sessionAge === 'nextMonth') m += 0.15
  if (dims.language === 'nonEnglish' || dims.language === 'codeSwitch') m += 0.03
  return m
}

function buildDimensions(idx: number): SpeakerRecognitionBreakdownDimensions {
  return {
    mic: MICS[idx % MICS.length]!,
    room: ROOMS[Math.floor(idx / MICS.length) % ROOMS.length]!,
    noise: NOISES[Math.floor(idx / (MICS.length * ROOMS.length)) % NOISES.length]!,
    sessionAge: AGES[Math.floor(idx / (MICS.length * ROOMS.length * NOISES.length)) % AGES.length]!,
    language:
      LANGS[
        Math.floor(idx / (MICS.length * ROOMS.length * NOISES.length * AGES.length)) % LANGS.length
      ]!
  }
}

const DEFAULT_SPEAKER_COUNT = 8
const DEFAULT_UNKNOWN_COUNT = 4
const ENROLLMENTS_PER_SPEAKER = 3
const TRIALS_PER_SPEAKER = 24
const TRIALS_PER_UNKNOWN = 8
/** Nominal duration per sample; keeps totalAudioMs bounded under allocation. */
const SAMPLE_MS = 1500

export function buildSyntheticCorpus(): RecognitionSyntheticCorpus {
  const enrolledSpeakers = Array.from({ length: DEFAULT_SPEAKER_COUNT }, (_, i) => `spk-${i + 1}`)
  const unknownSpeakers = Array.from({ length: DEFAULT_UNKNOWN_COUNT }, (_, i) => `unk-${i + 1}`)

  const enrollment: RecognitionEnrollmentSample[] = []
  for (const speakerId of enrolledSpeakers) {
    const base = baseSpeakerVector(speakerId)
    for (let i = 0; i < ENROLLMENTS_PER_SPEAKER; i += 1) {
      // Enrolment always uses `sameSession`; other ages appear only in trials.
      const vec = jitter(base, {
        seed: `enrol:${speakerId}:${i}`,
        magnitude: 0.03
      })
      enrollment.push({
        id: `enrol-${speakerId}-${i + 1}`,
        speakerId,
        session: 'sameSession',
        fingerprint: {
          vector: vec,
          durationMs: SAMPLE_MS
        }
      })
    }
  }

  const trials: RecognitionTrialSample[] = []

  // Enrolled-speaker trials: dimensions cycle over the condition matrix so
  // every enrolled speaker sees every mic × room × noise × age × language
  // slice with high probability.
  let trialIdx = 0
  for (const speakerId of enrolledSpeakers) {
    const base = baseSpeakerVector(speakerId)
    for (let i = 0; i < TRIALS_PER_SPEAKER; i += 1) {
      const dims = buildDimensions(trialIdx++)
      const vec = jitter(base, {
        seed: `trial:${speakerId}:${i}`,
        magnitude: jitterMagnitudeForConditions(dims)
      })
      trials.push({
        id: `trial-${speakerId}-${i + 1}`,
        speakerId,
        dimensions: dims,
        fingerprint: {
          vector: vec,
          durationMs: SAMPLE_MS
        }
      })
    }
  }

  // Open-set unknown trials — speakerId is null, but the underlying
  // pseudo-embedding is drawn from a distinct base so any adapter that
  // silently accepts them will fail the openSetUnknownFalseAccept floor.
  for (const unknownId of unknownSpeakers) {
    const base = baseSpeakerVector(`unknown:${unknownId}`)
    for (let i = 0; i < TRIALS_PER_UNKNOWN; i += 1) {
      const dims = buildDimensions(trialIdx++)
      const vec = jitter(base, {
        seed: `trial:unknown:${unknownId}:${i}`,
        magnitude: jitterMagnitudeForConditions(dims)
      })
      trials.push({
        id: `trial-unknown-${unknownId}-${i + 1}`,
        speakerId: null,
        dimensions: dims,
        fingerprint: {
          vector: vec,
          durationMs: SAMPLE_MS
        }
      })
    }
  }

  const totalAudioMs = (enrollment.length + trials.length) * SAMPLE_MS

  const fingerprint = fingerprintPayload({
    embeddingDim: CORPUS_EMBEDDING_DIM,
    enrolledSpeakers: enrolledSpeakers.length,
    unknownSpeakers: unknownSpeakers.length,
    enrolmentCount: enrollment.length,
    trialCount: trials.length,
    totalAudioMs
  })

  return {
    version: 1,
    evidenceDesignation: 'synthetic-regression-only',
    embeddingDim: CORPUS_EMBEDDING_DIM,
    enrolledSpeakers,
    unknownSpeakers,
    enrollment,
    trials,
    totalAudioMs,
    fingerprint
  }
}

export function stableStringify(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`
}
