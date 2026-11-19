/**
 * Post-service diarization scoring utilities (VRS-275).
 *
 * All metrics are computed on gold + predicted segment ms boundaries.
 * The harness never touches audio.
 */

import type {
  DiarizationAdapterReportRow,
  DiarizationBreakdownRow
} from '../../../tests/harnesses/speakerDiarization/diarizationGates/types'
import type { DiarizationGoldSegment, DiarizationSyntheticSession } from './corpus'
import type { DiarizationPredictedSegment } from './adapters/types'
import type { DiarizationAdapterRunResult } from './adapters/types'
import { percentile } from './adapters/types'
import type { DiarizationProfileId } from '../../../src/shared/speakerDiarization/diarizationProfile'

const FRAME_MS = 20

interface FrameLabel {
  speakerId: string | null
  overlap: boolean
  music: boolean
  unknown: boolean
}

function rasterize(
  session: DiarizationSyntheticSession,
  segments: readonly {
    startMs: number
    endMs: number
    speakerId: string | null
    overlap: boolean
    music?: boolean
    unknown?: boolean
  }[]
): FrameLabel[] {
  const frames = Math.max(1, Math.ceil(session.durationMs / FRAME_MS))
  const out: FrameLabel[] = new Array(frames)
  for (let i = 0; i < frames; i += 1) {
    out[i] = { speakerId: null, overlap: false, music: false, unknown: false }
  }
  for (const seg of segments) {
    const startFrame = Math.max(0, Math.floor(seg.startMs / FRAME_MS))
    const endFrame = Math.min(frames, Math.ceil(seg.endMs / FRAME_MS))
    for (let f = startFrame; f < endFrame; f += 1) {
      const frame = out[f]!
      if (seg.music) {
        // Music is non-speech: clear any prior speech/overlap label so later
        // scoring treats the frame as non-speech (false-alarm eligible).
        frame.music = true
        frame.speakerId = null
        frame.overlap = false
        continue
      }
      if (seg.overlap && frame.speakerId !== null && frame.speakerId !== seg.speakerId) {
        frame.overlap = true
      }
      if (seg.speakerId !== null) {
        // Deterministic tie-break: first speaker wins, overlap flagged.
        if (frame.speakerId === null) {
          frame.speakerId = seg.speakerId
        }
      }
      if (seg.unknown) frame.unknown = true
    }
  }
  return out
}

function frameFromGold(session: DiarizationSyntheticSession): FrameLabel[] {
  return rasterize(
    session,
    session.gold.map((g: DiarizationGoldSegment) => ({
      startMs: g.startMs,
      endMs: g.endMs,
      speakerId: g.speakerId,
      overlap: g.overlap,
      music: g.music
    }))
  )
}

function frameFromPredictions(
  session: DiarizationSyntheticSession,
  predictions: readonly DiarizationPredictedSegment[]
): FrameLabel[] {
  return rasterize(session, predictions)
}

/**
 * Build a mapping from predicted cluster id to the gold speaker that maximises
 * overlap (best-permutation assignment approximation via greedy on descending
 * overlap counts). This mirrors the standard DER convention where cluster
 * labels are aligned to gold before scoring confusion.
 */
function buildClusterMap(gold: FrameLabel[], pred: FrameLabel[]): Map<string, string | null> {
  const counts = new Map<string, Map<string | null, number>>()
  for (let i = 0; i < gold.length; i += 1) {
    const g = gold[i]!.speakerId
    const p = pred[i]!.speakerId
    if (p === null) continue
    const inner = counts.get(p) ?? new Map<string | null, number>()
    inner.set(g, (inner.get(g) ?? 0) + 1)
    counts.set(p, inner)
  }
  // Greedy: pick the (pred, gold) pair with the largest count until exhausted.
  const map = new Map<string, string | null>()
  const usedGold = new Set<string>()
  const flat: Array<{ pred: string; gold: string | null; count: number }> = []
  for (const [p, inner] of counts) {
    for (const [g, c] of inner) {
      flat.push({ pred: p, gold: g, count: c })
    }
  }
  flat.sort((a, b) => b.count - a.count)
  for (const entry of flat) {
    if (map.has(entry.pred)) continue
    if (entry.gold !== null && usedGold.has(entry.gold)) continue
    map.set(entry.pred, entry.gold)
    if (entry.gold !== null) usedGold.add(entry.gold)
  }
  return map
}

export interface SessionScore {
  readonly der: number
  readonly confusion: number
  readonly overlapMissRate: number
  readonly unknownRate: number
  readonly abstentionOnNonSpeech: number
  readonly alignmentErrorMs: number
  readonly processingLatencyMsPerAudioSec: number
}

function alignmentErrorMs(
  gold: readonly DiarizationGoldSegment[],
  predictions: readonly DiarizationPredictedSegment[]
): number {
  if (gold.length === 0 || predictions.length === 0) return 0
  let totalError = 0
  let count = 0
  for (const g of gold) {
    if (g.speakerId === null) continue
    let best = Infinity
    for (const p of predictions) {
      if (p.speakerId === null) continue
      const startDelta = Math.abs(p.startMs - g.startMs)
      const endDelta = Math.abs(p.endMs - g.endMs)
      const error = startDelta + endDelta
      if (error < best) best = error
    }
    if (Number.isFinite(best)) {
      totalError += best
      count += 1
    }
  }
  return count === 0 ? 0 : totalError / count
}

export function scoreSession(
  session: DiarizationSyntheticSession,
  predictions: readonly DiarizationPredictedSegment[],
  processingMs: number
): SessionScore {
  const goldFrames = frameFromGold(session)
  const predFrames = frameFromPredictions(session, predictions)
  const clusterMap = buildClusterMap(goldFrames, predFrames)

  let speechFrames = 0
  let confusion = 0
  let miss = 0
  let falseAlarm = 0
  let overlapFrames = 0
  let overlapMiss = 0
  let nonSpeechFrames = 0
  let nonSpeechAbstain = 0
  // unknownFrames removed — unknownRate is measured across totalFrames below.
  let unknownPredictions = 0

  const totalFrames = goldFrames.length
  for (let i = 0; i < totalFrames; i += 1) {
    const g = goldFrames[i]!
    const p = predFrames[i]!

    if (g.speakerId === null && !g.music) {
      // silence — should abstain
      nonSpeechFrames += 1
      if (p.speakerId === null) nonSpeechAbstain += 1
    } else if (g.music) {
      nonSpeechFrames += 1
      if (p.speakerId === null) nonSpeechAbstain += 1
    } else {
      // gold speech
      speechFrames += 1
      if (p.speakerId === null) {
        miss += 1
      } else {
        const mapped = clusterMap.get(p.speakerId) ?? p.speakerId
        if (mapped !== g.speakerId) confusion += 1
      }
      if (g.overlap) {
        overlapFrames += 1
        if (!p.overlap) overlapMiss += 1
      }
    }

    // False alarm: speech predicted on any non-speech gold frame (silence or music).
    // Use music flag as well as null speakerId so overlap-then-music raster order
    // cannot leave a stale speakerId that undercounts FA.
    if ((g.speakerId === null || g.music) && p.speakerId !== null) falseAlarm += 1
    if (p.unknown) unknownPredictions += 1
    // p.unknown with p.speakerId === null is a valid abstention; already counted.
  }

  const der = speechFrames === 0 ? 0 : (miss + confusion + falseAlarm) / speechFrames
  const conf = speechFrames === 0 ? 0 : confusion / speechFrames
  const overlapMissRate = overlapFrames === 0 ? 0 : overlapMiss / overlapFrames
  const abstentionOnNonSpeech = nonSpeechFrames === 0 ? 1 : nonSpeechAbstain / nonSpeechFrames
  const unknownRate = totalFrames === 0 ? 0 : unknownPredictions / totalFrames

  return {
    der,
    confusion: conf,
    overlapMissRate,
    unknownRate,
    abstentionOnNonSpeech,
    alignmentErrorMs: alignmentErrorMs(session.gold, predictions),
    processingLatencyMsPerAudioSec:
      session.durationMs === 0 ? 0 : (processingMs / session.durationMs) * 1000
  }
}

interface ScoredRun {
  readonly session: DiarizationSyntheticSession
  readonly score: SessionScore
  readonly result: DiarizationAdapterRunResult
}

function buildBreakdownRow(runs: readonly ScoredRun[]): DiarizationBreakdownRow[] {
  const groups = new Map<string, ScoredRun[]>()
  for (const run of runs) {
    const key = Object.values(run.session.dimensions).join('|')
    const arr = groups.get(key) ?? []
    arr.push(run)
    groups.set(key, arr)
  }
  const rows: DiarizationBreakdownRow[] = []
  for (const arr of groups.values()) {
    const first = arr[0]!
    rows.push({
      dimensions: first.session.dimensions,
      der: mean(arr.map((r) => r.score.der)),
      confusion: mean(arr.map((r) => r.score.confusion)),
      overlapMissRate: mean(arr.map((r) => r.score.overlapMissRate)),
      abstentionOnNonSpeech: mean(arr.map((r) => r.score.abstentionOnNonSpeech)),
      alignmentErrorMs: mean(arr.map((r) => r.score.alignmentErrorMs)),
      sampleCount: arr.length
    })
  }
  rows.sort((a, b) =>
    Object.values(a.dimensions).join('|').localeCompare(Object.values(b.dimensions).join('|'))
  )
  return rows
}

function mean(values: number[]): number {
  if (values.length === 0) return 0
  let sum = 0
  for (const v of values) sum += v
  return sum / values.length
}

export function summarizeAdapter(
  profileId: DiarizationProfileId,
  runs: readonly ScoredRun[]
): DiarizationAdapterReportRow {
  if (runs.length === 0) {
    return {
      profileId,
      status: 'BLOCKED',
      unavailableReason: 'No sessions scored',
      der: null,
      confusion: null,
      overlapMissRate: null,
      unknownRate: null,
      abstentionOnNonSpeech: null,
      alignmentErrorMs: null,
      processingLatencyMsPerAudioSecP95: null,
      rssBytes: null,
      diskBytes: null,
      packageDeltaBytes: null,
      sessionsScored: 0,
      breakdowns: []
    }
  }

  const first = runs[0]!.result
  const status = first.status
  const unavailable = first.unavailableReason
  const scored = runs.filter(
    (r) =>
      r.result.status === 'ok' || r.result.status === 'PASS' || r.result.predictions !== undefined
  )

  const latencies = scored.map((r) => r.score.processingLatencyMsPerAudioSec).sort((a, b) => a - b)
  const rss = scored.map((r) => r.result.runtime?.rssBytes ?? 0)
  const disk = scored.map((r) => r.result.runtime?.diskBytes ?? 0)
  const pkg = scored.map((r) => r.result.runtime?.packageDeltaBytes ?? 0)

  const isMeasured = scored.length > 0 && first.status !== 'UNAVAILABLE'

  return {
    profileId,
    status,
    unavailableReason: unavailable,
    der: isMeasured ? mean(scored.map((r) => r.score.der)) : null,
    confusion: isMeasured ? mean(scored.map((r) => r.score.confusion)) : null,
    overlapMissRate: isMeasured ? mean(scored.map((r) => r.score.overlapMissRate)) : null,
    unknownRate: isMeasured ? mean(scored.map((r) => r.score.unknownRate)) : null,
    abstentionOnNonSpeech: isMeasured
      ? mean(scored.map((r) => r.score.abstentionOnNonSpeech))
      : null,
    alignmentErrorMs: isMeasured ? mean(scored.map((r) => r.score.alignmentErrorMs)) : null,
    processingLatencyMsPerAudioSecP95: isMeasured ? percentile(latencies, 95) : null,
    rssBytes: isMeasured ? Math.max(...rss) : null,
    diskBytes: isMeasured ? Math.max(...disk) : null,
    packageDeltaBytes: isMeasured ? Math.max(...pkg) : null,
    sessionsScored: scored.length,
    breakdowns: isMeasured ? buildBreakdownRow(scored) : []
  }
}

export type { ScoredRun }
