import { readFileSync } from 'node:fs'
import { DropOldestPcmQueue } from './queue'
import { decodeWavPcm16 } from './wav'
import { localAgreement2, correctionChurn } from './policies/localAgreement2'
import { vadGateHops } from './policies/vadGate'
import { probeAlignAtt } from './policies/alignAtt'
import { percentile, realTimeFactor } from './metrics'
import { cpuPercentSince, cpusAllowedList, hardwareSnapshot, acceleratorSnapshot } from './hardware'
import type {
  Hypothesis,
  SpikeConfig,
  SpikeMetrics,
  TaggedReference,
  TranscriptionBackend
} from './schema'
import { SAMPLE_RATE, emptyReadiness, emptyWerBreakdown } from './schema'
import { FakeBackend } from './runtimes/fake'
import { tryCreateTransformersBackend } from './runtimes/transformers'
import { tryCreateWhisperCppBackend, whisperCppPackagingCost } from './runtimes/whisperCpp'
import { startEmbeddingContend } from './runtimes/embeddingContend'
import { tryCreateQwenMlxBackend, tryCreateQwenPytorchBackend } from './runtimes/qwen'
import { transformersJsPackagedBytes, whisperCppPackagedBytes } from './platformTable'
import { probePrefixRollback } from './policies/prefixRollback'
import { werOrEmpty } from './wer'

export interface HarnessRun {
  metrics: SpikeMetrics
  hypotheses: Hypothesis[]
}

export interface HarnessOptions {
  /** Feed audio on a wall-clock independent of decode. CLI default. */
  clocked?: boolean
  backend?: TranscriptionBackend
}

function loadReference(path: string | undefined): TaggedReference | null {
  if (!path) return null
  return JSON.parse(readFileSync(path, 'utf8')) as TaggedReference
}

async function createBackend(
  config: SpikeConfig,
  reference: TaggedReference | null
): Promise<{
  backend: TranscriptionBackend | null
  notes: string[]
  modelDownloadBytes: number
  packagedRuntimeBytes: number
  skipped?: SpikeMetrics['status']
  accelerator?: string
}> {
  const notes: string[] = []
  if (config.runtime === 'fake') {
    const text = reference?.text ?? 'in the beginning God created the heaven and the earth'
    const backend = new FakeBackend(config.id, text, {
      dropUnlessContext: config.contextPairId ? ['Baptist'] : []
    })
    await backend.load()
    notes.push('Fake backend ignores audio_ctx; encoder trim is only measurable on whisper.cpp.')
    return { backend, notes, modelDownloadBytes: 0, packagedRuntimeBytes: 0, accelerator: 'cpu' }
  }
  if (config.runtime === 'transformers-js') {
    const result = await tryCreateTransformersBackend(config.modelId, config.audioCtx)
    notes.push(...result.notes)
    if (!result.backend) {
      return {
        backend: null,
        notes,
        modelDownloadBytes: 0,
        packagedRuntimeBytes: transformersJsPackagedBytes(),
        skipped: 'skipped-missing-model'
      }
    }
    return {
      backend: result.backend,
      notes,
      modelDownloadBytes: result.modelDownloadBytes,
      packagedRuntimeBytes: transformersJsPackagedBytes() + result.modelDownloadBytes
    }
  }
  if (config.runtime === 'whisper-cpp') {
    const result = await tryCreateWhisperCppBackend(config.modelId, config.audioCtx)
    notes.push(...result.notes, ...result.packagingCost)
    if (!result.backend) {
      return {
        backend: null,
        notes,
        modelDownloadBytes: result.modelDownloadBytes,
        packagedRuntimeBytes: whisperCppPackagedBytes(),
        skipped: 'skipped-missing-model'
      }
    }
    return {
      backend: result.backend,
      notes,
      modelDownloadBytes: result.modelDownloadBytes,
      packagedRuntimeBytes: whisperCppPackagedBytes() + result.modelDownloadBytes
    }
  }
  if (config.runtime === 'qwen-mlx') {
    const result = await tryCreateQwenMlxBackend(config.modelId)
    notes.push(...result.notes)
    return {
      backend: result.backend,
      notes,
      modelDownloadBytes: result.modelDownloadBytes,
      packagedRuntimeBytes: result.packagedRuntimeBytes,
      skipped: result.backend ? undefined : result.skipped,
      accelerator: result.accelerator
    }
  }
  if (config.runtime === 'qwen-pytorch') {
    const result = await tryCreateQwenPytorchBackend(config.modelId)
    notes.push(...result.notes)
    return {
      backend: result.backend,
      notes,
      modelDownloadBytes: result.modelDownloadBytes,
      packagedRuntimeBytes: result.packagedRuntimeBytes,
      skipped: result.backend ? undefined : result.skipped,
      accelerator: result.accelerator
    }
  }
  notes.push(`unknown runtime ${config.runtime}`)
  return {
    backend: null,
    notes,
    modelDownloadBytes: 0,
    packagedRuntimeBytes: 0,
    skipped: 'skipped-missing-model'
  }
}

function emptyMetrics(
  config: SpikeConfig,
  notes: string[],
  status: SpikeMetrics['status'],
  align: ReturnType<typeof probeAlignAtt>,
  modelDownloadBytes: number,
  extra?: {
    packagedRuntimeBytes?: number
    accelerator?: string
    readiness?: SpikeMetrics['readiness']
  }
): SpikeMetrics {
  const accel = acceleratorSnapshot()
  return {
    configId: config.id,
    status,
    rtfSustained: 0,
    latencyMs: { p50: 0, p95: 0 },
    wer: emptyWerBreakdown(),
    correctionChurn: 0,
    peakRssBytes: process.memoryUsage().rss,
    cpuPct: 0,
    modelDownloadBytes,
    packagedRuntimeBytes: extra?.packagedRuntimeBytes ?? 0,
    dropped: { chunks: 0, audioMs: 0, bytes: 0 },
    alignAtt: align.status,
    alignAttGap: align.gap,
    readiness: extra?.readiness ?? emptyReadiness(),
    accelerator: extra?.accelerator ?? accel.accelerator,
    gpuMemoryBytes: accel.gpuMemoryBytes,
    finalText: '',
    notes: [...notes, ...whisperCppPackagingCost().filter(() => config.runtime === 'whisper-cpp')]
  }
}

export async function runHarness(
  config: SpikeConfig,
  options?: HarnessOptions
): Promise<HarnessRun> {
  const reference = loadReference(config.referencePath)
  const notes = [`hardware=${hardwareSnapshot()}`, `tier=${config.hardware.tier}`]
  if (config.hardware.approximated) {
    notes.push(`approximated: ${config.hardware.restriction ?? 'unspecified restriction'}`)
  }

  const align =
    config.policy === 'alignatt'
      ? probeAlignAtt(config.runtime)
      : { status: 'not-applicable' as const }
  if (config.policy === 'alignatt' && align.status === 'capability-gap') {
    notes.push(align.gap ?? 'AlignAtt capability gap')
  }
  if (config.policy === 'prefix-rollback') {
    const prefix = probePrefixRollback(config.runtime)
    notes.push(prefix.gap ?? 'prefix-rollback capability gap')
    return {
      metrics: emptyMetrics(config, notes, 'capability-gap', align, 0),
      hypotheses: []
    }
  }
  if (config.policy === 'rolling-window') {
    notes.push(
      'rolling-window is bounded re-decode of the queue snapshot (dictate.sh-style). It is not AlignAtt and not official vLLM prefix-rollback streaming.'
    )
  }

  let backend = options?.backend ?? null
  let modelDownloadBytes = 0
  let packagedRuntimeBytes = 0
  let accelerator = acceleratorSnapshot()
  const loadStarted = Date.now()
  if (backend) {
    await backend.load()
  } else {
    const created = await createBackend(config, reference)
    notes.push(...created.notes)
    backend = created.backend
    modelDownloadBytes = created.modelDownloadBytes
    packagedRuntimeBytes = created.packagedRuntimeBytes
    if (created.accelerator)
      accelerator = { accelerator: created.accelerator, gpuMemoryBytes: accelerator.gpuMemoryBytes }
    if (!backend) {
      return {
        metrics: emptyMetrics(
          config,
          notes,
          created.skipped ?? 'skipped-missing-model',
          align,
          modelDownloadBytes,
          {
            packagedRuntimeBytes,
            accelerator: accelerator.accelerator,
            readiness: { ...emptyReadiness(), coldLoadMs: Date.now() - loadStarted }
          }
        ),
        hypotheses: []
      }
    }
  }
  const coldLoadMs = Date.now() - loadStarted

  if (config.policy === 'alignatt' && align.status === 'capability-gap') {
    await backend.stop()
    return {
      metrics: emptyMetrics(config, notes, 'capability-gap', align, modelDownloadBytes, {
        packagedRuntimeBytes,
        accelerator: accelerator.accelerator,
        readiness: { ...emptyReadiness(), coldLoadMs }
      }),
      hypotheses: []
    }
  }

  try {
    const wav = decodeWavPcm16(readFileSync(config.audioPath))
    const pcm =
      wav.sampleRate === SAMPLE_RATE
        ? wav.samples
        : resampleLinear(wav.samples, wav.sampleRate, SAMPLE_RATE)
    const queue = new DropOldestPcmQueue(config.queue.capacityMs)
    const chunkSamples = Math.max(1, Math.round((config.chunkMs / 1000) * SAMPLE_RATE))
    const hypotheses: Hypothesis[] = []
    const latencies: number[] = []
    let previousHypothesis = ''
    let committed = ''
    let churnAccum = 0
    let churnCount = 0
    let inSpeech = false
    let vadShouldDecode = false
    let peakRss = process.memoryUsage().rss
    const audioDurationMs = (pcm.length / SAMPLE_RATE) * 1000
    let decodeMsTotal = 0
    let missedCadence = 0
    let offset = 0
    let tAudioMs = 0
    const clocked = options?.clocked === true
    const contend = config.contendEmbedding ? startEmbeddingContend() : null
    if (contend) notes.push('contendEmbedding: worker-thread CPU load approximating VRS-127')

    const warmupStart = Date.now()
    await backend.transcribeWindow(new Float32Array(SAMPLE_RATE), SAMPLE_RATE, config.contextPrompt)
    const warmupMs = Date.now() - warmupStart
    notes.push('warmup: 1s silence decode after load; excluded from sustained RTF and hypotheses')
    let firstHypothesisMs = 0
    const cpuStart = process.cpuUsage()
    const wallStart = Date.now()

    const decodeWindow = async (): Promise<void> => {
      const window = queue.snapshot()
      let shouldDecode = true
      if (config.policy === 'vad-gated') {
        shouldDecode = vadShouldDecode
        vadShouldDecode = false
      }
      if (config.policy === 'alignatt') shouldDecode = false
      if (!shouldDecode || window.length === 0) return
      if (window.length < Math.round(0.2 * SAMPLE_RATE)) return

      const audioAtDecode = tAudioMs
      const decodeStart = Date.now()
      const text = await backend!.transcribeWindow(window, SAMPLE_RATE, config.contextPrompt)
      const decodeMs = Date.now() - decodeStart
      decodeMsTotal += decodeMs
      let nextCommitted = committed
      if (config.policy === 'local-agreement-2') {
        nextCommitted = localAgreement2(previousHypothesis, text)
      } else if (
        config.policy === 'moonshine-stream' ||
        config.policy === 'vad-gated' ||
        config.policy === 'rolling-window'
      ) {
        if (text.trim()) nextCommitted = text
      }
      if (committed) {
        churnAccum += correctionChurn(committed, nextCommitted || committed)
        churnCount += 1
      }
      const tWallMs = Date.now() - wallStart
      if (nextCommitted) {
        latencies.push(clocked ? Math.max(0, tWallMs - audioAtDecode) : decodeMs)
        if (firstHypothesisMs === 0) firstHypothesisMs = tWallMs
      }
      committed = nextCommitted
      previousHypothesis = text
      hypotheses.push({
        tWallMs,
        tAudioMs,
        text,
        committed,
        isStable: config.policy !== 'local-agreement-2' || nextCommitted.length > 0
      })
      peakRss = Math.max(peakRss, process.memoryUsage().rss)
    }

    const pushChunk = (chunk: Float32Array): void => {
      queue.push(chunk)
      const vad = vadGateHops(chunk, inSpeech)
      inSpeech = vad.inSpeech
      if (vad.shouldDecode) vadShouldDecode = true
      offset += chunk.length
      tAudioMs = (offset / SAMPLE_RATE) * 1000
    }

    if (!clocked) {
      while (offset < pcm.length) {
        const end = Math.min(pcm.length, offset + chunkSamples)
        pushChunk(pcm.subarray(offset, end))
        await decodeWindow()
      }
    } else {
      let seq = 0
      let decodedSeq = 0
      let producerDone = false
      const consumer = (async () => {
        while (!producerDone || decodedSeq < seq) {
          if (decodedSeq < seq) {
            missedCadence += Math.max(0, seq - decodedSeq - 1)
            decodedSeq = seq
            await decodeWindow()
          } else {
            await new Promise((r) => setTimeout(r, 5))
          }
        }
      })()
      while (offset < pcm.length) {
        const elapsed = Date.now() - wallStart
        const target = Math.min(pcm.length, Math.round((elapsed / 1000) * SAMPLE_RATE))
        while (offset + chunkSamples <= target || (target >= pcm.length && offset < pcm.length)) {
          const end = Math.min(pcm.length, offset + chunkSamples)
          pushChunk(pcm.subarray(offset, end))
          seq += 1
          if (end >= pcm.length) break
        }
        if (offset >= pcm.length) break
        await new Promise((r) => setTimeout(r, 5))
      }
      producerDone = true
      await consumer
    }

    if (
      config.policy === 'vad-gated' &&
      queue.snapshot().length > 0 &&
      (hypotheses.length === 0 || inSpeech)
    ) {
      vadShouldDecode = true
      notes.push('VAD end-of-stream flush: trailing speech or no pause edge before EOF')
      await decodeWindow()
    }

    contend?.stop()
    const wallMs = Date.now() - wallStart
    const finalText = committed || previousHypothesis
    const wer = werOrEmpty(finalText, reference)
    const rtf = realTimeFactor(decodeMsTotal, audioDurationMs)
    notes.push(
      `clocked=${String(clocked)} decodeMsTotal=${String(decodeMsTotal)} missedCadence=${String(missedCadence)}`
    )
    notes.push(
      'dropped.audioMs is rolling-window overflow (capacity vs pushed audio), not by itself a load failure; RTF uses sum(decodeMs)/audioMs'
    )
    notes.push(`cpus_allowed=${cpusAllowedList()}`)
    notes.push(
      `accelerator=${accelerator.accelerator} cpuPct is process CPU time / wall, not a core-count; ~N00% does not mean N cores`
    )
    if (config.hardware.approximated && config.hardware.restriction) {
      const expected = config.hardware.restriction.replace(/^taskset -c /, '')
      const allowed = cpusAllowedList()
      if (allowed !== expected) {
        notes.push(`warning: cpus_allowed=${allowed} expected ${expected}`)
      } else {
        notes.push(`affinity applied: ${allowed}`)
      }
    }
    let status: SpikeMetrics['status'] = rtf >= 1 ? 'fail-rtf' : 'ok'
    if (config.family === 'qwen' && rtf >= 1) {
      status = 'fail-gate'
      notes.push('Qwen feasibility gate failed: sustained RTF >= 1; matrix is not expanded')
    }
    if (config.family === 'qwen' && !finalText && status === 'ok') {
      status = 'fail-gate'
      notes.push(
        'Qwen feasibility gate failed: persistent engine produced no usable hypothesis (empty transcript). RTF from empty/fast-fail decodes is not evidence of live viability.'
      )
    }
    const readiness = {
      coldLoadMs,
      warmupMs,
      firstHypothesisMs,
      coldStartToFirstHypothesisMs: coldLoadMs + warmupMs + firstHypothesisMs
    }
    const metrics: SpikeMetrics = {
      configId: config.id,
      status,
      rtfSustained: rtf,
      latencyMs: { p50: percentile(latencies, 50), p95: percentile(latencies, 95) },
      wer,
      correctionChurn: churnCount === 0 ? 0 : churnAccum / churnCount,
      peakRssBytes: peakRss,
      cpuPct: cpuPercentSince(cpuStart, wallMs),
      modelDownloadBytes,
      packagedRuntimeBytes,
      dropped: {
        chunks: queue.stats.droppedChunks,
        audioMs: queue.stats.droppedAudioMs,
        bytes: queue.stats.droppedBytes
      },
      alignAtt: align.status,
      alignAttGap: align.gap,
      readiness,
      accelerator: accelerator.accelerator,
      gpuMemoryBytes: accelerator.gpuMemoryBytes,
      finalText,
      notes
    }
    return { metrics, hypotheses }
  } finally {
    await backend.stop()
  }
}

function resampleLinear(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate) return input
  const ratio = fromRate / toRate
  const outLen = Math.floor(input.length / ratio)
  const out = new Float32Array(outLen)
  for (let i = 0; i < outLen; i++) {
    const src = i * ratio
    const i0 = Math.floor(src)
    const i1 = Math.min(input.length - 1, i0 + 1)
    const frac = src - i0
    out[i] = input[i0] * (1 - frac) + input[i1] * frac
  }
  return out
}
