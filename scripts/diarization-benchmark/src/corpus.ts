/**
 * Synthetic post-service diarization corpora (VRS-275).
 *
 * The corpus is entirely procedural: turn boundaries, speaker labels, overlap,
 * music, and non-speech regions are generated deterministically from seeds. No
 * copyrighted audio is downloaded, no network is touched, no real voices are
 * used. Each session is a JSON structure describing gold turns + condition
 * dimensions the harness reports against.
 */

import { createHash } from 'node:crypto'
import type {
  DiarizationBreakdownDimensions,
  DiarizationChannelCondition,
  DiarizationLanguageCondition,
  DiarizationMusicCondition,
  DiarizationNoiseCondition,
  DiarizationRoomCondition
} from '../../../tests/harnesses/speakerDiarization/diarizationGates/types'

export interface DiarizationGoldSegment {
  /** Start time in ms from session start. */
  readonly startMs: number
  /** End time in ms from session start (> startMs). */
  readonly endMs: number
  /** Gold speaker id. `null` = non-speech (music/silence/noise). */
  readonly speakerId: string | null
  /** True when this segment overlaps another gold segment. */
  readonly overlap: boolean
  /** True when this is a music / non-speech region. */
  readonly music: boolean
}

export interface DiarizationSyntheticSession {
  readonly id: string
  readonly durationMs: number
  readonly speakerIds: readonly string[]
  readonly gold: readonly DiarizationGoldSegment[]
  readonly dimensions: DiarizationBreakdownDimensions
  /** Deterministic fingerprint of the session — no PII, no audio. */
  readonly fingerprint: string
}

export interface DiarizationSyntheticCorpus {
  readonly version: 1
  readonly evidenceDesignation: 'synthetic-regression-only'
  readonly sessions: readonly DiarizationSyntheticSession[]
}

const ROOMS: readonly DiarizationRoomCondition[] = ['dry', 'reverb']
const NOISES: readonly DiarizationNoiseCondition[] = ['quiet', 'noisy']
const MUSICS: readonly DiarizationMusicCondition[] = ['noMusic', 'withMusic']
const LANGS: readonly DiarizationLanguageCondition[] = ['english', 'nonEnglish', 'codeSwitch']
const CHANNELS: readonly DiarizationChannelCondition[] = ['singleMic', 'lavAndFloor']

function fingerprintSession(payload: unknown): string {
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

interface BuildSessionInput {
  readonly id: string
  readonly speakerCount: number
  readonly durationMs: number
  readonly overlapFraction: number
  readonly musicFraction: number
  readonly dimensions: DiarizationBreakdownDimensions
}

function buildSession(input: BuildSessionInput): DiarizationSyntheticSession {
  const rand = seededRandom(input.id)
  const speakerIds = Array.from({ length: input.speakerCount }, (_, i) => `spk-${i + 1}`)

  const segments: DiarizationGoldSegment[] = []
  let cursor = 0
  let speakerIdx = 0

  while (cursor < input.durationMs) {
    const segMs = 800 + Math.floor(rand() * 2000)
    const end = Math.min(input.durationMs, cursor + segMs)

    const isMusic = rand() < input.musicFraction
    if (isMusic) {
      segments.push({ startMs: cursor, endMs: end, speakerId: null, overlap: false, music: true })
    } else {
      const spk = speakerIds[speakerIdx % speakerIds.length]!
      segments.push({
        startMs: cursor,
        endMs: end,
        speakerId: spk,
        overlap: false,
        music: false
      })
      // Insert overlap segment aligned to the tail of the last turn.
      if (rand() < input.overlapFraction && segments.length > 1) {
        const overlapStart = Math.max(cursor, end - 400)
        const overlapEnd = Math.min(input.durationMs, end + 200)
        const otherSpk = speakerIds[(speakerIdx + 1) % speakerIds.length]!
        if (overlapEnd > overlapStart) {
          segments.push({
            startMs: overlapStart,
            endMs: overlapEnd,
            speakerId: otherSpk,
            overlap: true,
            music: false
          })
        }
      }
      speakerIdx += 1
    }
    cursor = end
  }

  const fingerprint = fingerprintSession({
    id: input.id,
    speakerCount: input.speakerCount,
    durationMs: input.durationMs,
    segments: segments.length
  })

  return {
    id: input.id,
    durationMs: input.durationMs,
    speakerIds,
    gold: segments,
    dimensions: input.dimensions,
    fingerprint
  }
}

function buildDimensions(idx: number): DiarizationBreakdownDimensions {
  return {
    room: ROOMS[idx % ROOMS.length]!,
    noise: NOISES[Math.floor(idx / ROOMS.length) % NOISES.length]!,
    music: MUSICS[Math.floor(idx / (ROOMS.length * NOISES.length)) % MUSICS.length]!,
    language:
      LANGS[Math.floor(idx / (ROOMS.length * NOISES.length * MUSICS.length)) % LANGS.length]!,
    channel:
      CHANNELS[
        Math.floor(idx / (ROOMS.length * NOISES.length * MUSICS.length * LANGS.length)) %
          CHANNELS.length
      ]!
  }
}

export function buildSyntheticCorpus(): DiarizationSyntheticCorpus {
  const sessions: DiarizationSyntheticSession[] = []
  // 12 sessions with varying condition mixes. Each session <= 60s of audio,
  // 2–4 gold speakers. Total corpus stays under DIARIZATION_ALLOCATION_POLICY
  // maxCorpusDurationSecs when summed.
  const specs: Array<Omit<BuildSessionInput, 'dimensions'>> = [
    { id: 'ses-01', speakerCount: 2, durationMs: 30_000, overlapFraction: 0.05, musicFraction: 0 },
    {
      id: 'ses-02',
      speakerCount: 2,
      durationMs: 30_000,
      overlapFraction: 0.15,
      musicFraction: 0.05
    },
    { id: 'ses-03', speakerCount: 3, durationMs: 30_000, overlapFraction: 0.1, musicFraction: 0.1 },
    { id: 'ses-04', speakerCount: 3, durationMs: 45_000, overlapFraction: 0.2, musicFraction: 0 },
    { id: 'ses-05', speakerCount: 4, durationMs: 45_000, overlapFraction: 0.05, musicFraction: 0 },
    {
      id: 'ses-06',
      speakerCount: 4,
      durationMs: 45_000,
      overlapFraction: 0.15,
      musicFraction: 0.1
    },
    {
      id: 'ses-07',
      speakerCount: 2,
      durationMs: 60_000,
      overlapFraction: 0.05,
      musicFraction: 0.2
    },
    { id: 'ses-08', speakerCount: 3, durationMs: 60_000, overlapFraction: 0.1, musicFraction: 0.1 },
    {
      id: 'ses-09',
      speakerCount: 4,
      durationMs: 60_000,
      overlapFraction: 0.05,
      musicFraction: 0.05
    },
    { id: 'ses-10', speakerCount: 2, durationMs: 30_000, overlapFraction: 0, musicFraction: 0.3 },
    { id: 'ses-11', speakerCount: 3, durationMs: 45_000, overlapFraction: 0.25, musicFraction: 0 },
    { id: 'ses-12', speakerCount: 2, durationMs: 30_000, overlapFraction: 0.1, musicFraction: 0.1 }
  ]

  for (let i = 0; i < specs.length; i += 1) {
    const spec = specs[i]!
    sessions.push(buildSession({ ...spec, dimensions: buildDimensions(i) }))
  }

  return {
    version: 1,
    evidenceDesignation: 'synthetic-regression-only',
    sessions
  }
}

export function stableStringify(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`
}
