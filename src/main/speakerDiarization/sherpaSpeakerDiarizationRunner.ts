import { createSherpaModel } from '../ml/inferenceProvider'
import { decodeAudioMono16k } from '../recording/recordingDecoder'
import fs from 'node:fs'
import path from 'node:path'
import { downsampleTo16kHz } from '../../shared/audioPcm'
import {
  assertAnonymousClusterLabel,
  assertPostServiceOnly,
  type DiarizationAdapterClusterInput,
  type DiarizationAdapterInput,
  type DiarizationAdapterOutput,
  type DiarizationAdapterTurnInput
} from '../../shared/speakerDiarization'
import { computeNormalizedCentroid, type ClusterCentroidEntry } from './clusterCentroidStore'
import { manualBaselineAdapter } from './manualBaselineAdapter'
import type { DiarizationModelPaths } from './utilityProtocol'
import {
  WORSHIP_CLUSTER_LABEL,
  WORSHIP_GUARD_NOTE,
  isSpanGuardedAsWorship,
  maskWorshipAudio,
  type WorshipTimeSpan
} from './worshipSpanGuard'

export const SHERPA_DIARIZATION_CONFIG_VERSION = 'diarization-sherpa-v1' as const

const TARGET_SAMPLE_RATE = 16_000
const ANTI_ALIAS_CUTOFF_HZ = 7_200
const DEFAULT_CLUSTERING_THRESHOLD = 0.68
const MIN_SEGMENT_DURATION_SEC = 0.5
const MIN_SEGMENT_GAP_SEC = 0.5

const SEGMENTATION_CANDIDATES = [
  path.join('sherpa-onnx-reverb-diarization-v1', 'model.onnx'),
  path.join('sherpa-onnx-pyannote-segmentation-3-0', 'model.onnx'),
  'segmentation.onnx'
] as const

const EMBEDDING_CANDIDATES = [
  '3dspeaker_speech_eres2net_base_sv_zh-cn_3dspeaker_16k.onnx',
  '3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx',
  path.join('3dspeaker', 'model.onnx'),
  'embedding.onnx'
] as const

export interface SherpaDiarizationSegment {
  readonly start: number
  readonly end: number
  readonly speaker: number
}

export interface SherpaOfflineDiarizationInstance {
  readonly sampleRate?: number
  process(samples: Float32Array): SherpaDiarizationSegment[]
}

export interface SherpaEmbeddingStream {
  acceptWaveform(obj: { sampleRate: number; samples: Float32Array }): void
  inputFinished(): void
}

export interface SherpaSpeakerEmbeddingExtractorInstance {
  readonly dim?: number
  createStream(): SherpaEmbeddingStream
  isReady(stream: SherpaEmbeddingStream): boolean
  compute(stream: SherpaEmbeddingStream, enableExternalBuffer?: boolean): Float32Array
}

export interface SherpaDiarizationModule {
  OfflineSpeakerDiarization: new (
    config: Record<string, unknown>
  ) => SherpaOfflineDiarizationInstance
  SpeakerEmbeddingExtractor?: new (
    config: Record<string, unknown>
  ) => SherpaSpeakerEmbeddingExtractorInstance
}

export interface SherpaDiarizationInProcessOptions {
  readonly modelPaths?: DiarizationModelPaths | null
  readonly sherpaModule?: SherpaDiarizationModule
  readonly audioLoader?: (wavPath: string) => { samples: Float32Array; sampleRate: number } | null
  readonly recordingsDir: string
  readonly worshipSpans?: readonly WorshipTimeSpan[]
  readonly clusteringThreshold?: number
  readonly minDurationOn?: number
  readonly minDurationOff?: number
  readonly numClusters?: number
  readonly extractCentroids?: boolean
}

export interface SherpaDiarizationInProcessResult {
  readonly output: DiarizationAdapterOutput
  readonly centroids: readonly ClusterCentroidEntry[]
  readonly usedFallback: boolean
}

function findFirstModel(dirs: readonly string[], candidates: readonly string[]): string | null {
  for (const baseDir of dirs) {
    for (const rel of candidates) {
      const full = path.join(baseDir, rel)
      if (fs.existsSync(full)) return full
    }
  }
  return null
}

/**
 * Resolves local `sherpa-onnx` segmentation (Reverb / Pyannote) and 3D-Speaker
 * voiceprint extractor ONNX model paths across bundled and `userData` roots.
 */
export function resolveDiarizationModelPaths(
  appPath?: string,
  userDataPath?: string
): DiarizationModelPaths | null {
  const dirs: string[] = []
  if (typeof process.resourcesPath === 'string' && process.resourcesPath.length > 0) {
    dirs.push(path.join(process.resourcesPath, 'models', 'diarization'))
  }
  if (appPath) {
    dirs.push(path.join(appPath, 'resources', 'models', 'diarization'))
  }
  dirs.push(path.join(process.cwd(), 'resources', 'models', 'diarization'))
  if (userDataPath) {
    dirs.push(path.join(userDataPath, 'models', 'diarization'))
  } else {
    try {
      // Lazy Electron lookup keeps worker / Node processes independent of `app`.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const electron = require('electron') as { app?: { getPath?: (name: string) => string } }
      const ud = electron.app?.getPath?.('userData')
      if (ud) dirs.push(path.join(ud, 'models', 'diarization'))
    } catch {
      // app unavailable in isolated tests or utility workers
    }
  }

  const segmentationModel = findFirstModel(dirs, SEGMENTATION_CANDIDATES)
  const embeddingModel = findFirstModel(dirs, EMBEDDING_CANDIDATES)
  if (!segmentationModel || !embeddingModel) return null
  return { segmentationModel, embeddingModel }
}

/**
 * Applies a 2nd-order Butterworth low-pass biquad filter before decimation to
 * prevent high-frequency aliasing into the 0–8 kHz speaker band.
 */
function lowPassButterworth2ndOrder(
  samples: Float32Array,
  sampleRate: number,
  cutoffHz: number
): Float32Array {
  const boundedCutoff = Math.min(cutoffHz, sampleRate * 0.45)
  const omega0 = (2 * Math.PI * boundedCutoff) / sampleRate
  const cosOmega = Math.cos(omega0)
  const sinOmega = Math.sin(omega0)
  // Q = 1 / sqrt(2) gives maximally flat Butterworth magnitude response.
  const alpha = sinOmega / Math.SQRT2
  const a0 = 1 + alpha

  const b0 = (1 - cosOmega) / (2 * a0)
  const b1 = (1 - cosOmega) / a0
  const b2 = b0
  const a1 = (-2 * cosOmega) / a0
  const a2 = (1 - alpha) / a0

  const out = new Float32Array(samples.length)
  let z1 = 0
  let z2 = 0
  for (let i = 0; i < samples.length; i += 1) {
    const x = samples[i]!
    const y = b0 * x + z1
    z1 = b1 * x - a1 * y + z2
    z2 = b2 * x - a2 * y
    out[i] = y
  }
  return out
}

function resampleToMono16k(samples: Float32Array, sampleRate: number): Float32Array {
  if (sampleRate === TARGET_SAMPLE_RATE) return samples
  const prepared =
    sampleRate > TARGET_SAMPLE_RATE
      ? lowPassButterworth2ndOrder(samples, sampleRate, ANTI_ALIAS_CUTOFF_HZ)
      : samples
  return downsampleTo16kHz(prepared, sampleRate)
}

/**
 * Parses a standard PCM16 (`audioFormat === 1`) WAV file into mono 16 kHz
 * `Float32Array` samples. Returns `null` if missing or malformed.
 */
export function readWavMono16k(
  filePath: string
): { samples: Float32Array; sampleRate: number } | null {
  try {
    if (!fs.existsSync(filePath)) return null
    const buf = fs.readFileSync(filePath)
    if (buf.length < 44) return null
    if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
      return null
    }

    let offset = 12
    let hasFmt = false
    let audioFormat = 0
    let channels = 1
    let sampleRate = TARGET_SAMPLE_RATE
    let bitsPerSample = 16
    let dataOffset = -1
    let dataLength = 0

    while (offset + 8 <= buf.length) {
      const chunkId = buf.toString('ascii', offset, offset + 4)
      const chunkSize = buf.readUInt32LE(offset + 4)
      const bodyStart = offset + 8
      if (chunkId === 'fmt ' && chunkSize >= 16 && bodyStart + chunkSize <= buf.length) {
        hasFmt = true
        audioFormat = buf.readUInt16LE(bodyStart)
        channels = buf.readUInt16LE(bodyStart + 2)
        sampleRate = buf.readUInt32LE(bodyStart + 4) || TARGET_SAMPLE_RATE
        bitsPerSample = buf.readUInt16LE(bodyStart + 14)
      } else if (chunkId === 'data' && dataOffset < 0) {
        dataOffset = bodyStart
        dataLength = Math.min(chunkSize, Math.max(0, buf.length - bodyStart))
      }
      if (hasFmt && dataOffset >= 0) break
      offset = bodyStart + chunkSize + (chunkSize % 2)
    }

    if (
      !hasFmt ||
      dataOffset < 0 ||
      dataLength <= 0 ||
      audioFormat !== 1 ||
      channels <= 0 ||
      channels > 16 ||
      bitsPerSample !== 16
    ) {
      return null
    }
    const totalFrames = Math.floor(dataLength / (channels * 2))
    if (totalFrames <= 0) return null

    const mono = new Float32Array(totalFrames)
    for (let i = 0; i < totalFrames; i += 1) {
      let sum = 0
      const frameBase = dataOffset + i * channels * 2
      for (let c = 0; c < channels; c += 1) {
        sum += buf.readInt16LE(frameBase + c * 2) / 32768
      }
      mono[i] = sum / channels
    }

    if (sampleRate === TARGET_SAMPLE_RATE) {
      return { samples: mono, sampleRate: TARGET_SAMPLE_RATE }
    }
    return {
      samples: resampleToMono16k(mono, sampleRate),
      sampleRate: TARGET_SAMPLE_RATE
    }
  } catch {
    return null
  }
}

function loadSherpaModule(): SherpaDiarizationModule {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('sherpa-onnx-node') as SherpaDiarizationModule
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const err = new Error('Diarization run cancelled')
    err.name = 'AbortError'
    throw err
  }
}

function overlapUs(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  const s = Math.max(aStart, bStart)
  const e = Math.min(aEnd, bEnd)
  return Math.max(0, e - s)
}

function extractClusterCentroids(
  sherpa: SherpaDiarizationModule,
  embeddingModelPath: string,
  samples: Float32Array,
  sampleRate: number,
  segments: readonly SherpaDiarizationSegment[],
  labelBySpeaker: ReadonlyMap<number, string>
): ClusterCentroidEntry[] {
  const { SpeakerEmbeddingExtractor } = sherpa
  if (!SpeakerEmbeddingExtractor || segments.length === 0 || labelBySpeaker.size === 0) {
    return []
  }
  try {
    const extractor = createSherpaModel(
      'Speaker archive embeddings',
      (provider) =>
        new SpeakerEmbeddingExtractor({
          model: embeddingModelPath,
          numThreads: 2,
          provider,
          debug: 0
        })
    )

    const vectorsByLabel = new Map<string, Float32Array[]>()
    for (const seg of segments) {
      const label = labelBySpeaker.get(seg.speaker)
      if (!label || seg.end - seg.start < 0.3) continue
      const startSample = Math.max(0, Math.floor(seg.start * sampleRate))
      const endSample = Math.min(samples.length, Math.ceil(seg.end * sampleRate))
      if (endSample - startSample < Math.floor(sampleRate * 0.25)) continue

      const vec = extractor.run((model) => {
        const stream = model.createStream()
        stream.acceptWaveform({ sampleRate, samples: samples.subarray(startSample, endSample) })
        stream.inputFinished()
        if (!model.isReady(stream)) return null
        // enableExternalBuffer=false avoids shared ArrayBuffer crashes in Electron.
        return model.compute(stream, false)
      })
      if (!vec?.length) continue

      const bucket = vectorsByLabel.get(label) ?? []
      bucket.push(vec)
      vectorsByLabel.set(label, bucket)
    }

    const entries: ClusterCentroidEntry[] = []
    for (const [clusterLabel, vectors] of vectorsByLabel.entries()) {
      const centroid = computeNormalizedCentroid(vectors)
      if (!centroid) continue
      entries.push({
        clusterLabel,
        dimension: centroid.length,
        vector: Array.from(centroid),
        segmentCount: vectors.length
      })
    }
    return entries
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.warn(`[speakerDiarization] Centroid extraction skipped: ${msg}`)
    return []
  }
}

/**
 * Executes local `sherpa-onnx` diarization + worship guard + centroid
 * extraction in the current process (utility worker or unit test harness).
 */
export async function runSherpaDiarizationInProcess(
  input: DiarizationAdapterInput,
  options: SherpaDiarizationInProcessOptions
): Promise<SherpaDiarizationInProcessResult> {
  assertPostServiceOnly('post_service')
  throwIfAborted(input.signal)

  const modelPaths =
    options.modelPaths !== undefined ? options.modelPaths : resolveDiarizationModelPaths()
  if (!modelPaths) {
    return {
      output: await manualBaselineAdapter.run(input),
      centroids: [],
      usedFallback: true
    }
  }

  const audioPath = path.join(options.recordingsDir, input.recording.fileName)
  const audio = options.audioLoader
    ? options.audioLoader(audioPath)
    : ((await decodeAudioMono16k(audioPath, input.signal)) ?? readWavMono16k(audioPath))
  if (!audio || audio.samples.length === 0) {
    return {
      output: await manualBaselineAdapter.run(input),
      centroids: [],
      usedFallback: true
    }
  }

  throwIfAborted(input.signal)
  await input.yieldIfBusy?.()

  const worshipSpans = options.worshipSpans ?? []
  const originUs = input.recording.serviceTimeOriginUs ?? 0
  const normalizedAudio =
    audio.sampleRate === TARGET_SAMPLE_RATE
      ? audio.samples
      : resampleToMono16k(audio.samples, audio.sampleRate)
  // Mutate in-place only when this call owns the buffer exclusively.
  const canMutateInPlace = !options.audioLoader || normalizedAudio !== audio.samples
  const maskedSamples = maskWorshipAudio(
    normalizedAudio,
    TARGET_SAMPLE_RATE,
    originUs,
    worshipSpans,
    canMutateInPlace
  )

  try {
    const sherpa = options.sherpaModule ?? loadSherpaModule()
    const diarization = createSherpaModel(
      'Speaker diarization',
      (provider) =>
        new sherpa.OfflineSpeakerDiarization({
          segmentation: {
            pyannote: { model: modelPaths.segmentationModel },
            numThreads: 2,
            provider,
            debug: 0
          },
          embedding: {
            model: modelPaths.embeddingModel,
            numThreads: 2,
            provider,
            debug: 0
          },
          clustering: {
            numClusters: options.numClusters ?? -1,
            threshold: options.clusteringThreshold ?? DEFAULT_CLUSTERING_THRESHOLD
          },
          minDurationOn: options.minDurationOn ?? MIN_SEGMENT_DURATION_SEC,
          minDurationOff: options.minDurationOff ?? MIN_SEGMENT_GAP_SEC
        })
    )

    const rawSegments = diarization
      .run((model) => model.process(maskedSamples))
      .filter((seg) => seg.end > seg.start)
      .map((seg) => ({
        ...seg,
        startServiceUs: originUs + Math.round(seg.start * 1_000_000),
        endServiceUs: originUs + Math.round(seg.end * 1_000_000)
      }))
      .filter((seg) => !isSpanGuardedAsWorship(seg.startServiceUs, seg.endServiceUs, worshipSpans))

    throwIfAborted(input.signal)

    const speakerIdsInOrder: number[] = []
    const labelBySpeaker = new Map<number, string>()
    const clusterIndexByLabel = new Map<string, number>()
    const clusters: DiarizationAdapterClusterInput[] = []

    const ensureCluster = (label: string): number => {
      const existing = clusterIndexByLabel.get(label)
      if (existing !== undefined) return existing
      assertAnonymousClusterLabel(label)
      const idx = clusters.length
      clusterIndexByLabel.set(label, idx)
      clusters.push({ label, anonymous: true, sourceTurnCount: 0 })
      return idx
    }

    for (const seg of rawSegments) {
      if (!labelBySpeaker.has(seg.speaker)) {
        speakerIdsInOrder.push(seg.speaker)
        const label = `speaker_${speakerIdsInOrder.length}`
        labelBySpeaker.set(seg.speaker, label)
        ensureCluster(label)
      }
    }

    let turns: DiarizationAdapterTurnInput[] = []
    if (input.transcriptSegments.length > 0) {
      const sorted = [...input.transcriptSegments].sort((a, b) => a.sequence - b.sequence)
      for (let i = 0; i < sorted.length; i += 1) {
        throwIfAborted(input.signal)
        if (input.yieldIfBusy && i > 0 && i % 32 === 0) {
          await input.yieldIfBusy()
        }
        const tSeg = sorted[i]!
        const next = sorted[i + 1]
        const gapAfterUs =
          next && tSeg.endServiceUs !== null && next.startServiceUs !== null
            ? Math.max(0, next.startServiceUs - tSeg.endServiceUs)
            : null

        if (isSpanGuardedAsWorship(tSeg.startServiceUs, tSeg.endServiceUs, worshipSpans)) {
          const worshipIdx = ensureCluster(WORSHIP_CLUSTER_LABEL)
          turns.push({
            speakerClusterIndex: worshipIdx,
            source: 'auto',
            transcriptSegmentIds: [tSeg.id],
            startServiceUs: tSeg.startServiceUs,
            endServiceUs: tSeg.endServiceUs,
            overlap: false,
            gapAfterUs,
            confidence: null,
            notes: WORSHIP_GUARD_NOTE
          })
          continue
        }

        let bestSpeaker: number | null = null
        let bestOverlap = 0
        const overlappingSpeakers = new Set<number>()
        if (tSeg.startServiceUs != null && tSeg.endServiceUs != null) {
          for (const dSeg of rawSegments) {
            const ov = overlapUs(
              tSeg.startServiceUs,
              tSeg.endServiceUs,
              dSeg.startServiceUs,
              dSeg.endServiceUs
            )
            if (ov > 0) {
              overlappingSpeakers.add(dSeg.speaker)
              if (ov > bestOverlap) {
                bestOverlap = ov
                bestSpeaker = dSeg.speaker
              }
            }
          }
        }

        const clusterLabel = bestSpeaker != null ? labelBySpeaker.get(bestSpeaker) : undefined
        const speakerClusterIndex = clusterLabel !== undefined ? ensureCluster(clusterLabel) : null
        const durationUs =
          tSeg.startServiceUs != null && tSeg.endServiceUs != null
            ? Math.max(1, tSeg.endServiceUs - tSeg.startServiceUs)
            : 0
        const confidence =
          bestSpeaker != null && durationUs > 0
            ? Math.min(1, Math.round((bestOverlap / durationUs) * 100) / 100)
            : null

        turns.push({
          speakerClusterIndex,
          source: 'auto',
          transcriptSegmentIds: [tSeg.id],
          startServiceUs: tSeg.startServiceUs,
          endServiceUs: tSeg.endServiceUs,
          overlap: overlappingSpeakers.size > 1,
          gapAfterUs,
          confidence,
          notes: null
        })
      }
    } else {
      const combined: DiarizationAdapterTurnInput[] = []
      for (const dSeg of rawSegments) {
        const clusterIdx = ensureCluster(labelBySpeaker.get(dSeg.speaker)!)
        combined.push({
          speakerClusterIndex: clusterIdx,
          source: 'auto',
          transcriptSegmentIds: [],
          startServiceUs: dSeg.startServiceUs,
          endServiceUs: dSeg.endServiceUs,
          overlap: false,
          gapAfterUs: null,
          confidence: 0.85,
          notes: null
        })
      }
      for (const wSpan of worshipSpans) {
        const worshipIdx = ensureCluster(WORSHIP_CLUSTER_LABEL)
        combined.push({
          speakerClusterIndex: worshipIdx,
          source: 'auto',
          transcriptSegmentIds: [],
          startServiceUs: wSpan.startServiceUs,
          endServiceUs: wSpan.endServiceUs,
          overlap: false,
          gapAfterUs: null,
          confidence: null,
          notes: WORSHIP_GUARD_NOTE
        })
      }
      combined.sort((a, b) => (a.startServiceUs ?? 0) - (b.startServiceUs ?? 0))
      turns = combined.map((cur, idx) => {
        const next = combined[idx + 1]
        const gapAfterUs =
          next && cur.endServiceUs !== null && next.startServiceUs !== null
            ? Math.max(0, next.startServiceUs - cur.endServiceUs)
            : null
        return { ...cur, gapAfterUs }
      })
    }

    const rawCounts = new Array<number>(clusters.length).fill(0)
    for (const turn of turns) {
      if (turn.speakerClusterIndex != null && rawCounts[turn.speakerClusterIndex] !== undefined) {
        rawCounts[turn.speakerClusterIndex]! += 1
      }
    }

    const oldToNewIndex = new Map<number, number>()
    const remappedLabels = new Map<string, string>()
    const finalizedClusters: DiarizationAdapterClusterInput[] = []
    let nextSpeakerOrdinal = 0
    for (let oldIdx = 0; oldIdx < clusters.length; oldIdx += 1) {
      const count = rawCounts[oldIdx] ?? 0
      if (count <= 0) continue
      const cluster = clusters[oldIdx]!
      let finalLabel = cluster.label
      if (cluster.label !== WORSHIP_CLUSTER_LABEL && cluster.label.startsWith('speaker_')) {
        nextSpeakerOrdinal += 1
        finalLabel = `speaker_${nextSpeakerOrdinal}`
      }
      assertAnonymousClusterLabel(finalLabel)
      const newIdx = finalizedClusters.length
      oldToNewIndex.set(oldIdx, newIdx)
      remappedLabels.set(cluster.label, finalLabel)
      finalizedClusters.push({
        label: finalLabel,
        anonymous: true,
        sourceTurnCount: count
      })
    }

    if (finalizedClusters.length === 0) {
      return {
        output: await manualBaselineAdapter.run(input),
        centroids: [],
        usedFallback: true
      }
    }

    const finalizedTurns: DiarizationAdapterTurnInput[] = turns.map((turn) => ({
      ...turn,
      speakerClusterIndex:
        turn.speakerClusterIndex === null
          ? null
          : (oldToNewIndex.get(turn.speakerClusterIndex) ?? null)
    }))

    let centroids: ClusterCentroidEntry[] = []
    if (options.extractCentroids !== false) {
      const survivingLabelBySpeaker = new Map<number, string>()
      for (const [speakerId, oldLabel] of labelBySpeaker.entries()) {
        const remapped = remappedLabels.get(oldLabel)
        if (remapped) survivingLabelBySpeaker.set(speakerId, remapped)
      }
      centroids = extractClusterCentroids(
        sherpa,
        modelPaths.embeddingModel,
        maskedSamples,
        TARGET_SAMPLE_RATE,
        rawSegments,
        survivingLabelBySpeaker
      )
    }

    return {
      output: {
        clusters: finalizedClusters,
        turns: finalizedTurns,
        notes: worshipSpans.length > 0 ? WORSHIP_GUARD_NOTE : undefined
      },
      centroids,
      usedFallback: false
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err
    const msg = err instanceof Error ? err.message : String(err)
    console.warn(`[speakerDiarization] Sherpa adapter failed (${msg}); falling back to baseline`)
    return {
      output: await manualBaselineAdapter.run(input),
      centroids: [],
      usedFallback: true
    }
  }
}
