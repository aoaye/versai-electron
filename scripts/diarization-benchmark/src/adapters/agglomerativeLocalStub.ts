/**
 * Agglomerative local clustering stub (VRS-275).
 *
 * Demonstrates the adapter shape for a local-only speaker clustering profile
 * without shipping a real embedding model. We deterministically derive a
 * "pseudo-embedding" for each gold segment from its id, cluster with a
 * single-link agglomerative pass, and emit labels. This stub deliberately
 * cannot represent a real speaker; it is not shippable and always reports
 * DEFER regardless of the numbers it happens to produce.
 */

import { createHash } from 'node:crypto'
import { assertPostServiceOnly } from '../../../../src/shared/speakerDiarization/diarizationProfile'
import type { DiarizationSyntheticSession } from '../corpus'
import type {
  DiarizationAdapter,
  DiarizationAdapterRunResult,
  DiarizationPredictedSegment
} from './types'
import { estimateRssBytes } from './types'

const DIM = 16

function hashEmbed(seed: string): Float32Array {
  const bytes = createHash('sha256').update(seed).digest()
  const out = new Float32Array(DIM)
  for (let i = 0; i < DIM; i += 1) {
    out[i] = (bytes[i]! / 255) * 2 - 1
  }
  // L2 normalize
  let norm = 0
  for (let i = 0; i < DIM; i += 1) norm += out[i]! * out[i]!
  const scale = norm > 0 ? 1 / Math.sqrt(norm) : 1
  for (let i = 0; i < DIM; i += 1) out[i] = out[i]! * scale
  return out
}

function cosine(a: Float32Array, b: Float32Array): number {
  let dot = 0
  for (let i = 0; i < DIM; i += 1) dot += a[i]! * b[i]!
  return dot
}

function clusterAgglomerative(embeddings: Float32Array[], targetClusters: number): number[] {
  const n = embeddings.length
  if (n === 0) return []
  const labels: number[] = embeddings.map((_, i) => i)
  const clusters = new Map<number, number[]>()
  for (let i = 0; i < n; i += 1) clusters.set(i, [i])

  while (clusters.size > targetClusters) {
    let best: { a: number; b: number; sim: number } | null = null
    const ids = Array.from(clusters.keys())
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        const a = ids[i]!
        const b = ids[j]!
        // single link: use centroid similarity for determinism
        const ca = clusters.get(a)!
        const cb = clusters.get(b)!
        const sa = new Float32Array(DIM)
        for (const idx of ca) for (let k = 0; k < DIM; k += 1) sa[k]! += embeddings[idx]![k]!
        for (let k = 0; k < DIM; k += 1) sa[k]! /= ca.length
        const sb = new Float32Array(DIM)
        for (const idx of cb) for (let k = 0; k < DIM; k += 1) sb[k]! += embeddings[idx]![k]!
        for (let k = 0; k < DIM; k += 1) sb[k]! /= cb.length
        const sim = cosine(sa, sb)
        if (!best || sim > best.sim) best = { a, b, sim }
      }
    }
    if (!best) break
    const merged = clusters.get(best.a)!.concat(clusters.get(best.b)!)
    clusters.delete(best.b)
    clusters.set(best.a, merged)
    for (const idx of merged) labels[idx] = best.a
  }

  // Compact cluster ids to 0..k-1
  const remap = new Map<number, number>()
  const compact: number[] = new Array(n).fill(0)
  for (let i = 0; i < n; i += 1) {
    const cid = labels[i]!
    if (!remap.has(cid)) remap.set(cid, remap.size)
    compact[i] = remap.get(cid)!
  }
  return compact
}

export const agglomerativeLocalStubAdapter: DiarizationAdapter = {
  profileId: 'agglomerative_local_stub',
  async run(session: DiarizationSyntheticSession) {
    assertPostServiceOnly('post_service')
    const started = performance.now()

    const speechSegments = session.gold.filter((s) => s.speakerId !== null)
    const nonSpeech = session.gold.filter((s) => s.speakerId === null)

    // Deterministic pseudo-embeddings derived from segment index + speaker id
    // hint. We deliberately DO NOT use the raw gold speaker label as the
    // clustering signal — instead we key on the segment index modulo a bounded
    // dictionary so the stub demonstrates a plausible clustering error surface
    // without silently reproducing gold.
    const embeddings = speechSegments.map((seg, idx) =>
      hashEmbed(`${session.id}:${idx}:${seg.overlap ? 'ov' : 'nv'}`)
    )
    const targetClusters = Math.min(
      session.speakerIds.length,
      Math.max(2, Math.floor(embeddings.length / 4))
    )
    const clusterLabels = clusterAgglomerative(embeddings, targetClusters)

    const predictions: DiarizationPredictedSegment[] = []
    let speechCursor = 0
    for (const segment of session.gold) {
      if (segment.speakerId === null) {
        predictions.push({
          startMs: segment.startMs,
          endMs: segment.endMs,
          speakerId: null,
          overlap: false,
          unknown: false
        })
      } else {
        const label = clusterLabels[speechCursor] ?? 0
        speechCursor += 1
        predictions.push({
          startMs: segment.startMs,
          endMs: segment.endMs,
          speakerId: `cluster-${label + 1}`,
          overlap: segment.overlap,
          unknown: false
        })
      }
    }
    const processingMs = performance.now() - started

    const result: DiarizationAdapterRunResult = {
      profileId: 'agglomerative_local_stub',
      // DEFER regardless of numbers: no real speaker embeddings.
      status: 'DEFER',
      unavailableReason:
        'Local hash-embedding + agglomerative clustering stub. Demonstrates the adapter shape without a real speaker representation; do not ship as an automatic profile.',
      predictions,
      runtime: {
        processingMs,
        audioSecs: session.durationMs / 1000,
        rssBytes: estimateRssBytes(session.gold.length, 4 * DIM + 64),
        diskBytes: (speechSegments.length + nonSpeech.length) * 32,
        packageDeltaBytes: 0
      }
    }
    return result
  }
}
