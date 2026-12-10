import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { cpus, tmpdir } from 'node:os'
import { join, relative, resolve, sep } from 'node:path'
import { parseArgs } from 'node:util'
import { z } from 'zod'
import { AudioCaptureGateway } from '../../src/main/audio/audioCaptureGateway'
import { SileroVad } from '../../src/main/audio/sileroVad'
import { VadPipeline } from '../../src/main/audio/vadPipeline'
import {
  SherpaZipformerEngine,
  type ZipformerFinalizationTrace
} from '../../src/main/transcription/sherpaZipformerEngine'
import { TranscriptStabilizer } from '../../src/main/transcription/transcriptStabilizer'
import {
  resolveWhisperSecondPassModelDir,
  type SherpaOfflineAsrModule
} from '../../src/main/transcription/whisperSecondPassFinalizer'
import { AUDIO_FRAME_TARGET_SAMPLES, AUDIO_SAMPLE_RATE } from '../../src/shared/audioCapture'
import { floatToPcm16, pcm16ToFloat32 } from '../../src/shared/audioPcm'
import {
  defaultTranscriptionConfig,
  type TranscriptionEngine
} from '../../src/shared/transcription'
import { decodeWavPcm16 } from '../transcribe-spike/src/wav'
import { sequenceErrorRate, tokenize } from '../transcribe-spike/src/wer'
import { scoreEnglishText, type EnglishTextScore } from './qualityMetrics'

const rowSchema = z.object({
  id: z.string().min(1),
  audio: z.string().min(1),
  language: z.string().min(1),
  cohort: z.string().min(1),
  reference: z.string().trim().min(1),
  critical_spans: z
    .array(
      z.object({
        kind: z.enum(['scripture', 'name', 'number']),
        alternatives: z.array(z.string().refine((value) => tokenize(value).length > 0)).min(1)
      })
    )
    .default([]),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  duration_seconds: z.number().positive()
})
type Clip = z.infer<typeof rowSchema> & { pcm: Int16Array }
type Mode = 'low-power' | 'balanced' | 'quality'
interface FinalizationReport {
  utterances: ZipformerFinalizationTrace[]
  zipformer: EnglishTextScore
  whisperWithZipformerFallback: EnglishTextScore
  reconciled: EnglishTextScore
  committed: EnglishTextScore
}
type Measure = ReturnType<typeof score>
interface ClipResult extends Measure {
  id: string
  language: string
  cohort: string
  seconds: number
  computeMs: number
  firstTextMs?: number
  firstUsefulMs?: number
  lastCommitMs?: number
  maxFrameWorkMs?: number
  committedRewrites?: number
  partialRevisions?: number
  droppedFrames?: number
  vadEnds?: number
  finalization?: FinalizationReport
  displayDeltas?: string[]
  text: string
}

function score(
  language: string,
  reference: string,
  text: string
): {
  wordError?: number
  hanError?: number
  empty: boolean
  retainsBothScripts?: boolean
} {
  const latin = (input: string): string[] => tokenize(input.replace(/\p{Script=Han}/gu, ' '))
  const han = (input: string): string[] => input.match(/\p{Script=Han}/gu) ?? []
  const useHan = language.startsWith('zh')
  return {
    wordError:
      !useHan || language.includes('+')
        ? sequenceErrorRate(latin(reference), latin(text))
        : undefined,
    hanError: useHan ? sequenceErrorRate(han(reference), han(text)) : undefined,
    empty: text.trim().length === 0,
    retainsBothScripts: language.includes('+')
      ? han(text).length > 0 && latin(text).length > 0
      : undefined
  }
}

function loadCorpus(manifest: string): { clips: Clip[]; sha256: string } {
  const root = realpathSync(resolve(manifest, '..'))
  const source = readFileSync(manifest, 'utf8')
  const ids = new Set<string>()
  const digests = new Set<string>()
  const clips = source
    .trim()
    .split('\n')
    .map((line, index) => {
      const row = rowSchema.parse(JSON.parse(line))
      if (ids.has(row.id) || digests.has(row.sha256))
        throw new Error(`Duplicate clip at line ${index + 1}`)
      ids.add(row.id)
      digests.add(row.sha256)
      const audio = realpathSync(resolve(root, row.audio))
      const localPath = relative(root, audio)
      if (localPath === '..' || localPath.startsWith(`..${sep}`)) {
        throw new Error(`Audio must be inside the corpus directory: ${row.id}`)
      }
      const wav = readFileSync(audio)
      if (createHash('sha256').update(wav).digest('hex') !== row.sha256) {
        throw new Error(`Checksum mismatch: ${row.id}`)
      }
      const { samples, sampleRate } = decodeWavPcm16(wav)
      if (
        sampleRate !== AUDIO_SAMPLE_RATE ||
        Math.abs(samples.length / sampleRate - row.duration_seconds) > 1 / sampleRate
      ) {
        throw new Error(`Audio rate or duration mismatch: ${row.id}`)
      }
      return { ...row, pcm: floatToPcm16(samples.map((sample) => sample * (32767 / 32768))) }
    })
  return { clips, sha256: createHash('sha256').update(source).digest('hex') }
}

async function replay(
  clip: Clip,
  engine: TranscriptionEngine,
  gateway: AudioCaptureGateway,
  vad: VadPipeline,
  utterances?: ZipformerFinalizationTrace[]
): Promise<ClipResult> {
  const stabilizer = new TranscriptStabilizer({ policyId: 'streaming-direct' })
  vad.resetSession()
  engine.resetBuffer?.()
  const leadMs = 400
  const samplesPerMs = AUDIO_SAMPLE_RATE / 1000
  const pcm = new Int16Array(clip.pcm.length + (leadMs + 1200) * samplesPerMs)
  pcm.set(clip.pcm, leadMs * samplesPerMs)
  let frameEndMs = 0
  let firstTextMs: number | undefined
  let firstUsefulMs: number | undefined
  let lastCommitMs: number | undefined
  let committedRewrites = 0
  let maxFrameWorkMs = 0
  let partialRevisions = 0
  let previousPartial = ''
  let vadEnds = 0
  const displayDeltas: string[] = []
  const removeHypothesis = engine.onHypothesis((event) => {
    const elapsed = Math.max(0, frameEndMs - leadMs)
    firstTextMs ??= elapsed
    if (tokenize(event.text).length >= 2) firstUsefulMs ??= elapsed
    const previous = stabilizer.getSnapshot().retrieval.committedText
    const next = stabilizer.ingest(event)
    if (next && !next.retrieval.committedText.startsWith(previous)) committedRewrites++
    if (event.kind === 'final') {
      lastCommitMs = elapsed - clip.duration_seconds * 1000
      previousPartial = ''
      if (utterances && next?.revision) {
        const { previousCommitted, committedText } = next.revision
        if (committedText.startsWith(previousCommitted)) {
          displayDeltas.push(committedText.slice(previousCommitted.length).trim())
        }
      }
    } else {
      if (previousPartial && !event.text.startsWith(previousPartial)) partialRevisions++
      previousPartial = event.text
    }
  })
  const removeEnd = vad.subscribeEvents(({ type }) => {
    if (type !== 'speechEnd') return
    vadEnds++
    engine.notifySpeechEnd?.()
  })
  const dropsBefore = gateway.getStats().droppedFrames
  const started = performance.now()
  try {
    for (let i = 0; i < pcm.length; i += AUDIO_FRAME_TARGET_SAMPLES) {
      const frame = pcm.subarray(i, i + AUDIO_FRAME_TARGET_SAMPLES)
      frameEndMs = (i + frame.length) / samplesPerMs
      const frameStarted = performance.now()
      gateway.pushFrame(frame, 1_000_000 + frameEndMs)
      maxFrameWorkMs = Math.max(maxFrameWorkMs, performance.now() - frameStarted)
    }
    engine.notifySpeechEnd?.()
  } finally {
    removeEnd()
    removeHypothesis()
  }
  const computeMs = performance.now() - started
  const text = stabilizer.getSnapshot().retrieval.committedText
  const scoreStage = (candidate: string): EnglishTextScore =>
    scoreEnglishText(clip.reference, candidate, clip.critical_spans)
  const finalization = utterances && {
    utterances: [...utterances],
    zipformer: scoreStage(utterances.map((row) => row.pass1Text).join(' ')),
    whisperWithZipformerFallback: scoreStage(
      utterances.map((row) => row.secondPassText || row.pass1Text).join(' ')
    ),
    reconciled: scoreStage(utterances.map((row) => row.reconciledText).join(' ')),
    committed: scoreStage(text)
  }
  return {
    id: clip.id,
    language: clip.language,
    cohort: clip.cohort,
    seconds: clip.duration_seconds,
    computeMs,
    firstTextMs,
    firstUsefulMs,
    lastCommitMs,
    maxFrameWorkMs,
    committedRewrites,
    partialRevisions,
    droppedFrames: gateway.getStats().droppedFrames - dropsBefore,
    vadEnds,
    finalization,
    displayDeltas: utterances && displayDeltas,
    text,
    ...score(clip.language, clip.reference, text)
  }
}

async function english(
  clips: Clip[],
  mode: Mode,
  hotwordsDir: string,
  trace = false
): Promise<ClipResult[]> {
  const utterances: ZipformerFinalizationTrace[] = []
  const engine = new SherpaZipformerEngine({
    hotwordsDir,
    onFinalization: trace ? (utterance) => utterances.push(utterance) : undefined
  })
  const vad = new VadPipeline({ detector: new SileroVad() })
  const gateway = new AudioCaptureGateway()
  gateway.setConsumer(vad.consumeFrame)
  vad.subscribePcm((pcm, timing) => engine.pushAudio(pcm16ToFloat32(pcm), timing))
  await engine.start(defaultTranscriptionConfig({ performanceMode: mode }))
  try {
    const results: ClipResult[] = []
    for (const clip of clips) {
      utterances.length = 0
      results.push(await replay(clip, engine, gateway, vad, trace ? utterances : undefined))
    }
    return results
  } finally {
    await engine.stop()
  }
}

function offline(clips: Clip[], model: string, policy: 'auto' | 'fixed'): ClipResult[] {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const sherpa = require('sherpa-onnx-node') as SherpaOfflineAsrModule
  const models = new Map<string, InstanceType<SherpaOfflineAsrModule['OfflineRecognizer']>>()
  return clips
    .filter((clip) => policy === 'auto' || !clip.language.includes('+'))
    .map((clip) => {
      const language = policy === 'auto' ? '' : clip.language.split('-')[0]
      let recognizer = models.get(language)
      if (!recognizer) {
        recognizer = new sherpa.OfflineRecognizer({
          featConfig: { sampleRate: AUDIO_SAMPLE_RATE, featureDim: 80 },
          modelConfig: {
            whisper: {
              encoder: join(model, 'base-encoder.int8.onnx'),
              decoder: join(model, 'base-decoder.int8.onnx'),
              language,
              task: 'transcribe',
              tailPaddings: -1
            },
            tokens: join(model, 'base-tokens.txt'),
            numThreads: 4,
            provider: 'cpu'
          }
        })
        models.set(language, recognizer)
      }
      const started = performance.now()
      const stream = recognizer.createStream()
      stream.acceptWaveform({ sampleRate: AUDIO_SAMPLE_RATE, samples: pcm16ToFloat32(clip.pcm) })
      recognizer.decode(stream)
      const text = recognizer.getResult(stream).text?.trim() ?? ''
      return {
        id: clip.id,
        language: clip.language,
        cohort: clip.cohort,
        seconds: clip.duration_seconds,
        computeMs: performance.now() - started,
        text,
        ...score(clip.language, clip.reference, text)
      }
    })
}

interface CohortResult {
  group: string
  clips: number
  meanClipWordError?: number
  meanClipHanError?: number
  empty: number
  bothScripts?: number
  firstTextP95Ms?: number
  firstUsefulP95Ms?: number
  firstUsefulMissing?: number
  clipEndToLastCommitP95Ms?: number
  frameWorkP95Ms?: number
  computeRatio: number
}

function summarize(rows: ClipResult[]): CohortResult[] {
  const groups = new Map<string, ClipResult[]>()
  for (const row of rows) {
    const key = `${row.language}/${row.cohort}`
    const group = groups.get(key) ?? []
    group.push(row)
    groups.set(key, group)
  }
  const numbers = (group: ClipResult[], key: keyof ClipResult): number[] =>
    group.map((row) => row[key]).filter((value): value is number => typeof value === 'number')
  const mean = (values: number[]): number | undefined =>
    values.length ? values.reduce((a, b) => a + b, 0) / values.length : undefined
  const p95 = (values: number[]): number | undefined =>
    values.sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1]
  return [...groups].map(([group, entries]) => ({
    group,
    clips: entries.length,
    meanClipWordError: mean(numbers(entries, 'wordError')),
    meanClipHanError: mean(numbers(entries, 'hanError')),
    empty: entries.filter((row) => row.empty).length,
    bothScripts:
      entries[0].retainsBothScripts === undefined
        ? undefined
        : entries.filter((row) => row.retainsBothScripts).length,
    firstTextP95Ms: p95(numbers(entries, 'firstTextMs')),
    firstUsefulP95Ms: p95(numbers(entries, 'firstUsefulMs')),
    firstUsefulMissing:
      entries[0].maxFrameWorkMs === undefined
        ? undefined
        : entries.filter((row) => row.firstUsefulMs === undefined).length,
    clipEndToLastCommitP95Ms: p95(numbers(entries, 'lastCommitMs')),
    frameWorkP95Ms: p95(numbers(entries, 'maxFrameWorkMs')),
    computeRatio:
      entries.reduce((sum, row) => sum + row.computeMs, 0) /
      (1000 * entries.reduce((sum, row) => sum + row.seconds, 0))
  }))
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      manifest: { type: 'string' },
      out: { type: 'string' },
      'whisper-base': { type: 'string' },
      gate: { type: 'boolean' },
      stages: { type: 'boolean' }
    }
  })
  if (!values.manifest || !values.out)
    throw new Error('Provide --manifest <manifest.jsonl> --out <report.json>')
  if (!resolveWhisperSecondPassModelDir())
    throw new Error('Bundled Whisper Tiny English is required for the Balanced comparison')
  const { clips, sha256 } = loadCorpus(values.manifest)
  const englishClips = clips.filter(({ language }) => /^en(?:-|$)/.test(language))
  if (!englishClips.length) throw new Error('Manifest has no English-only clips for Zipformer')
  const temp = mkdtempSync(join(tmpdir(), 'versai-corpus-'))
  try {
    const runs: Record<string, ClipResult[]> = {
      'zipformer-low-power': await english(englishClips, 'low-power', temp),
      'zipformer-balanced': await english(englishClips, 'balanced', temp)
    }
    if (values.stages) {
      runs['zipformer-quality-before-qwen'] = await english(englishClips, 'quality', temp, true)
    }
    if (values['whisper-base']) {
      const model = resolve(values['whisper-base'])
      runs['whisper-base-offline-auto'] = offline(clips, model, 'auto')
      runs['whisper-base-offline-fixed'] = offline(clips, model, 'fixed')
    }
    const lowPower = runs['zipformer-low-power']
    const balanced = runs['zipformer-balanced']
    const paired = balanced.map((row, i) => ({
      id: row.id,
      wordErrorDelta: row.wordError! - lowPower[i].wordError!
    }))
    const failures = Object.entries(runs).flatMap(([run, rows]) =>
      rows.flatMap((row) => {
        const issues: string[] = []
        if (row.droppedFrames) issues.push('dropped audio frames')
        if (row.committedRewrites) issues.push('committed transcript rewrites')
        return issues.map((issue) => `${run}/${row.id}: ${issue}`)
      })
    )
    const staged = runs['zipformer-quality-before-qwen']
    if (staged) {
      staged.forEach((row, i) => {
        if (row.id !== balanced[i].id || row.text !== balanced[i].text) {
          failures.push(`quality/${row.id}: ASR text differs from Balanced before Qwen`)
        }
      })
    }
    writeFileSync(
      values.out,
      JSON.stringify(
        {
          schemaVersion: 1,
          manifestSha256: sha256,
          platform: process.platform,
          arch: process.arch,
          cpu: cpus()[0]?.model,
          node: process.version,
          stabilityFailures: failures,
          secondPassComparison: {
            improved: paired.filter(({ wordErrorDelta }) => wordErrorDelta < 0).length,
            regressed: paired.filter(({ wordErrorDelta }) => wordErrorDelta > 0).length,
            unchanged: paired.filter(({ wordErrorDelta }) => wordErrorDelta === 0).length
          },
          runs: Object.fromEntries(
            Object.entries(runs).map(([id, rows]) => [
              id,
              { summary: summarize(rows), clips: rows }
            ])
          )
        },
        null,
        2
      ) + '\n'
    )
    if (values.gate && failures.length) throw new Error(failures.join('\n'))
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}

void main().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
