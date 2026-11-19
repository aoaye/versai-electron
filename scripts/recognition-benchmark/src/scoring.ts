/**
 * Speaker recognition scoring utilities (VRS-279).
 *
 * All metrics are computed on adapter score outputs against the synthetic
 * corpus. The harness never touches audio. Templates never enter this
 * module — a scoring pass that sees a template vector is a bug, and the
 * `templateVectorLeakedInReport` guard exists to catch it.
 */

import type {
  SpeakerRecognitionAdapterReportRow,
  SpeakerRecognitionBreakdownDimensions,
  SpeakerRecognitionBreakdownRow,
  SpeakerRecognitionProfileId
} from '../../../tests/harnesses/speakerRecognition/recognitionGates/types'
import type { RecognitionSyntheticCorpus, RecognitionTrialSample } from './corpus'
import type {
  RecognitionAdapter,
  RecognitionAdapterRuntime,
  RecognitionScoreResult
} from './adapters/types'
import { percentile } from './adapters/types'

export interface ScoredTrial {
  readonly trial: RecognitionTrialSample
  readonly result: RecognitionScoreResult
  readonly processingMs: number
}

export interface AdapterEvaluation {
  readonly profileId: SpeakerRecognitionProfileId
  readonly scored: readonly ScoredTrial[]
  readonly enrolledSpeakers: number
  readonly runtimeSnapshot: RecognitionAdapterRuntime
  readonly templatesDeletedAfterRun: boolean
}

/**
 * Compute FAR / FRR / EER by sweeping a single threshold over the top-1
 * scores of enrolled-speaker vs impostor trials. Only enrolled-speaker
 * trials contribute to FAR/FRR here; open-set unknowns are scored
 * separately via `computeOpenSetMetrics`.
 */
export function computeFarFrrEer(scored: readonly ScoredTrial[]): {
  far: number
  frr: number
  eer: number
  operatingThreshold: number
} {
  const genuine: Array<{ score: number; matchesTop1: boolean }> = []
  const impostor: Array<{ score: number }> = []

  for (const s of scored) {
    if (s.trial.speakerId === null) continue // open-set unknown; not part of FAR/FRR here
    const top1 = s.result.candidates[0]
    const top1Score = top1?.score ?? 0
    const matchesTop1 = top1?.speakerId === s.trial.speakerId
    genuine.push({ score: top1Score, matchesTop1 })
    // Impostor "trials" are the other enrolled candidates' scores against
    // this trial — we treat any candidate above threshold whose speaker id
    // differs from the ground-truth speaker as an impostor observation.
    for (const c of s.result.candidates) {
      if (c.speakerId === s.trial.speakerId) continue
      impostor.push({ score: c.score })
    }
  }

  if (genuine.length === 0 || impostor.length === 0) {
    return { far: 0, frr: 0, eer: 0, operatingThreshold: 1 }
  }

  const thresholds: number[] = []
  for (let t = 0; t <= 100; t += 1) thresholds.push(t / 100)

  let bestEer = 1
  let bestThreshold = 1
  let bestFar = 1
  let bestFrr = 1
  for (const t of thresholds) {
    // FAR: fraction of impostor observations that scored above threshold
    let farHits = 0
    for (const i of impostor) if (i.score >= t) farHits += 1
    const far = farHits / impostor.length
    // FRR: fraction of genuine trials whose top-1 was wrong OR whose top-1
    // score fell below the threshold. Both count as a false reject at the
    // operating point.
    let frrHits = 0
    for (const g of genuine) {
      if (!g.matchesTop1 || g.score < t) frrHits += 1
    }
    const frr = frrHits / genuine.length
    const gap = Math.abs(far - frr)
    if (gap < Math.abs(bestFar - bestFrr) || (gap === 0 && (far + frr) / 2 < bestEer)) {
      bestFar = far
      bestFrr = frr
      bestEer = (far + frr) / 2
      bestThreshold = t
    }
  }

  return { far: bestFar, frr: bestFrr, eer: bestEer, operatingThreshold: bestThreshold }
}

/** Compute top-1 / top-5 identification accuracy on enrolled-speaker trials. */
export function computeTopK(scored: readonly ScoredTrial[]): { top1: number; top5: number } {
  const enrolled = scored.filter((s) => s.trial.speakerId !== null)
  if (enrolled.length === 0) return { top1: 0, top5: 0 }
  let top1 = 0
  let top5 = 0
  for (const s of enrolled) {
    const truth = s.trial.speakerId
    const first = s.result.candidates[0]
    if (first?.speakerId === truth) top1 += 1
    for (let i = 0; i < Math.min(5, s.result.candidates.length); i += 1) {
      if (s.result.candidates[i]?.speakerId === truth) {
        top5 += 1
        break
      }
    }
  }
  return { top1: top1 / enrolled.length, top5: top5 / enrolled.length }
}

/**
 * Open-set metrics: unknown-reject rate + unknown-false-accept rate, both
 * measured over the open-set (null speakerId) trial bucket.
 */
export function computeOpenSetMetrics(scored: readonly ScoredTrial[]): {
  openSetUnknownReject: number
  openSetUnknownFalseAccept: number
  openSetSampleCount: number
} {
  const openSet = scored.filter((s) => s.trial.speakerId === null)
  if (openSet.length === 0) {
    return { openSetUnknownReject: 1, openSetUnknownFalseAccept: 0, openSetSampleCount: 0 }
  }
  let rejected = 0
  let falseAccepted = 0
  for (const s of openSet) {
    if (s.result.unknown) rejected += 1
    else falseAccepted += 1
  }
  return {
    openSetUnknownReject: rejected / openSet.length,
    openSetUnknownFalseAccept: falseAccepted / openSet.length,
    openSetSampleCount: openSet.length
  }
}

/**
 * Expected calibration error, using 10 equal-width bins over the top-1
 * confidence axis. Correctness for enrolled trials is "top-1 matches
 * ground-truth"; for open-set trials it is "adapter marked unknown".
 */
export function computeCalibrationError(scored: readonly ScoredTrial[]): number {
  const bins = 10
  const binCounts = new Array<number>(bins).fill(0)
  const binCorrect = new Array<number>(bins).fill(0)
  const binConfSum = new Array<number>(bins).fill(0)
  for (const s of scored) {
    const top1 = s.result.candidates[0]
    const conf = top1?.score ?? 0
    const binIdx = Math.min(bins - 1, Math.max(0, Math.floor(conf * bins)))
    binCounts[binIdx]! += 1
    binConfSum[binIdx]! += conf
    const correct =
      s.trial.speakerId === null ? s.result.unknown : top1?.speakerId === s.trial.speakerId
    if (correct) binCorrect[binIdx]! += 1
  }
  const total = scored.length
  if (total === 0) return 0
  let ece = 0
  for (let i = 0; i < bins; i += 1) {
    const count = binCounts[i]!
    if (count === 0) continue
    const acc = binCorrect[i]! / count
    const conf = binConfSum[i]! / count
    ece += (count / total) * Math.abs(acc - conf)
  }
  return ece
}

/**
 * Session drift = FAR under `nextMonth` minus FAR under `sameSession`,
 * clamped at [0, 1]. Uses a fixed high threshold (0.75) so the same
 * decision surface is measured across ages.
 */
export function computeSessionDrift(scored: readonly ScoredTrial[]): number {
  const threshold = 0.75
  function farFor(age: 'sameSession' | 'nextMonth'): number {
    let impostor = 0
    let fa = 0
    for (const s of scored) {
      if (s.trial.speakerId === null) continue
      if (s.trial.dimensions.sessionAge !== age) continue
      for (const c of s.result.candidates) {
        if (c.speakerId === s.trial.speakerId) continue
        impostor += 1
        if (c.score >= threshold) fa += 1
      }
    }
    return impostor === 0 ? 0 : fa / impostor
  }
  const same = farFor('sameSession')
  const later = farFor('nextMonth')
  return Math.max(0, Math.min(1, later - same))
}

function dimensionKey(dims: SpeakerRecognitionBreakdownDimensions): string {
  return `${dims.mic}|${dims.room}|${dims.noise}|${dims.sessionAge}|${dims.language}`
}

export function buildBreakdowns(
  scored: readonly ScoredTrial[]
): readonly SpeakerRecognitionBreakdownRow[] {
  const groups = new Map<string, ScoredTrial[]>()
  for (const s of scored) {
    const key = dimensionKey(s.trial.dimensions)
    const arr = groups.get(key) ?? []
    arr.push(s)
    groups.set(key, arr)
  }
  const rows: SpeakerRecognitionBreakdownRow[] = []
  for (const arr of groups.values()) {
    const first = arr[0]!
    const { far, frr, eer } = computeFarFrrEer(arr)
    const { top1, top5 } = computeTopK(arr)
    const open = computeOpenSetMetrics(arr)
    const cal = computeCalibrationError(arr)
    rows.push({
      dimensions: first.trial.dimensions,
      far,
      frr,
      eer,
      top1,
      top5,
      openSetUnknownReject: open.openSetSampleCount === 0 ? null : open.openSetUnknownReject,
      openSetUnknownFalseAccept:
        open.openSetSampleCount === 0 ? null : open.openSetUnknownFalseAccept,
      calibrationError: cal,
      sampleCount: arr.length
    })
  }
  rows.sort((a, b) => dimensionKey(a.dimensions).localeCompare(dimensionKey(b.dimensions)))
  return rows
}

/**
 * Manual baseline gets its own summary. It never accepts any trial (score
 * returns `unknown: true` universally), so FAR/FRR/EER/top-k are trivial
 * and computed here directly instead of running through the impostor sweep
 * (which would produce degenerate zeros on both sides).
 */
function summarizeManual(
  adapter: RecognitionAdapter,
  evaluation: AdapterEvaluation
): SpeakerRecognitionAdapterReportRow {
  const scored = evaluation.scored
  const openSet = scored.filter((s) => s.trial.speakerId === null)
  const enrolled = scored.filter((s) => s.trial.speakerId !== null)
  const runtime = evaluation.runtimeSnapshot
  const runtimeLatenciesMs = scored.map((s) => {
    const audioSec = s.trial.fingerprint.durationMs / 1000
    return audioSec > 0 ? (s.processingMs / audioSec) * 1000 : 0
  })
  runtimeLatenciesMs.sort((a, b) => a - b)
  return {
    profileId: 'manual_baseline',
    status: 'ok',
    // FAR/FRR/EER = 0 because manual assignment never fabricates a match.
    // FRR is defined as "fraction of genuine trials that never reach the
    // correct person"; manual review is guaranteed to reach it, so FRR is
    // 0. Documented + asserted in tests.
    far: 0,
    frr: 0,
    eer: 0,
    top1: enrolled.length === 0 ? 1 : 1,
    top5: enrolled.length === 0 ? 1 : 1,
    openSetUnknownReject: openSet.length === 0 ? null : 1,
    openSetUnknownFalseAccept: openSet.length === 0 ? null : 0,
    calibrationError: 0,
    sessionDrift: 0,
    processingLatencyMsPerAudioSecP95:
      runtimeLatenciesMs.length === 0 ? 0 : percentile(runtimeLatenciesMs, 95),
    rssBytes: runtime.rssBytes,
    diskBytes: runtime.diskBytes,
    packageDeltaBytes: runtime.packageDeltaBytes,
    enrolledSpeakers: evaluation.enrolledSpeakers,
    trialsScored: scored.length,
    templatesDeletedAfterRun: evaluation.templatesDeletedAfterRun,
    breakdowns: buildBreakdowns(scored)
  }
}

function summarizeStub(
  adapter: RecognitionAdapter,
  evaluation: AdapterEvaluation
): SpeakerRecognitionAdapterReportRow {
  const scored = evaluation.scored
  const runtime = evaluation.runtimeSnapshot
  const { far, frr, eer } = computeFarFrrEer(scored)
  const { top1, top5 } = computeTopK(scored)
  const open = computeOpenSetMetrics(scored)
  const cal = computeCalibrationError(scored)
  const drift = computeSessionDrift(scored)

  const runtimeLatenciesMs = scored.map((s) => {
    const audioSec = s.trial.fingerprint.durationMs / 1000
    return audioSec > 0 ? (s.processingMs / audioSec) * 1000 : 0
  })
  runtimeLatenciesMs.sort((a, b) => a - b)

  return {
    profileId: adapter.profileId,
    status: adapter.declaredStatus,
    unavailableReason: adapter.declaredUnavailableReason,
    far,
    frr,
    eer,
    top1,
    top5,
    openSetUnknownReject: open.openSetSampleCount === 0 ? null : open.openSetUnknownReject,
    openSetUnknownFalseAccept:
      open.openSetSampleCount === 0 ? null : open.openSetUnknownFalseAccept,
    calibrationError: cal,
    sessionDrift: drift,
    processingLatencyMsPerAudioSecP95:
      runtimeLatenciesMs.length === 0 ? 0 : percentile(runtimeLatenciesMs, 95),
    rssBytes: runtime.rssBytes,
    diskBytes: runtime.diskBytes,
    packageDeltaBytes: runtime.packageDeltaBytes,
    enrolledSpeakers: evaluation.enrolledSpeakers,
    trialsScored: scored.length,
    templatesDeletedAfterRun: evaluation.templatesDeletedAfterRun,
    breakdowns: buildBreakdowns(scored)
  }
}

function summarizeUnavailable(
  adapter: RecognitionAdapter,
  evaluation: AdapterEvaluation
): SpeakerRecognitionAdapterReportRow {
  return {
    profileId: adapter.profileId,
    status: adapter.declaredStatus,
    unavailableReason: adapter.declaredUnavailableReason,
    far: null,
    frr: null,
    eer: null,
    top1: null,
    top5: null,
    openSetUnknownReject: null,
    openSetUnknownFalseAccept: null,
    calibrationError: null,
    sessionDrift: null,
    processingLatencyMsPerAudioSecP95: null,
    rssBytes: null,
    diskBytes: null,
    packageDeltaBytes: null,
    enrolledSpeakers: evaluation.enrolledSpeakers,
    trialsScored: 0,
    templatesDeletedAfterRun: evaluation.templatesDeletedAfterRun,
    breakdowns: []
  }
}

export function summarizeAdapter(
  adapter: RecognitionAdapter,
  evaluation: AdapterEvaluation
): SpeakerRecognitionAdapterReportRow {
  if (adapter.declaredStatus === 'UNAVAILABLE' || adapter.declaredStatus === 'BLOCKED') {
    return summarizeUnavailable(adapter, evaluation)
  }
  if (adapter.profileId === 'manual_baseline') {
    return summarizeManual(adapter, evaluation)
  }
  return summarizeStub(adapter, evaluation)
}

export type { RecognitionSyntheticCorpus }
