import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { cpus, tmpdir } from 'node:os'
import { basename, join, relative, resolve, sep } from 'node:path'
import { parseArgs } from 'node:util'
import { setImmediate as yieldToIo, setTimeout as delay } from 'node:timers/promises'
import { z } from 'zod'
import { AudioCaptureGateway } from '../../src/main/audio/audioCaptureGateway'
import { SileroVad } from '../../src/main/audio/sileroVad'
import { VadPipeline } from '../../src/main/audio/vadPipeline'
import {
  SherpaZipformerEngine,
  type ZipformerFinalizationTrace
} from '../../src/main/transcription/sherpaZipformerEngine'
import { PackedAsrEngine } from '../../src/main/transcription/packedAsrEngine'
import { ASR_PACKS, isAsrPackId } from '../../src/shared/transcription/modelPacks'
import { TranscriptStabilizer } from '../../src/main/transcription/transcriptStabilizer'
import {
  resolveWhisperSecondPassModelDir,
  WhisperSecondPassFinalizer,
  type SherpaOfflineAsrModule
} from '../../src/main/transcription/whisperSecondPassFinalizer'
import { normalizeBookAlias } from '../../src/shared/bookAliasNormalization'
import { parseEmbeddedSpokenReferences } from '../../src/shared/referenceParser'
import type { BookResolver } from '../../src/shared/scriptureReference'
import bookAliases from '../../src/db/data/book-aliases-en.json'
import canonBooks from '../../src/db/data/canon-books.json'
import { AUDIO_FRAME_TARGET_SAMPLES, AUDIO_SAMPLE_RATE } from '../../src/shared/audioCapture'
import { floatToPcm16, pcm16ToFloat32 } from '../../src/shared/audioPcm'
import {
  defaultTranscriptionConfig,
  normalizePerformanceMode,
  type TranscriptionEngine
} from '../../src/shared/transcription'
import { tryCreateWhisperCppBackend } from '../transcribe-spike/src/runtimes/whisperCpp'
import { decodeWavPcm16 } from '../transcribe-spike/src/wav'
import { sequenceErrorRate, tokenize } from '../transcribe-spike/src/wer'
import { scoreCriticalSpans, scoreEnglishText, type EnglishTextScore } from './qualityMetrics'
import { HybridReplayEngine } from './hybridReplay'
import { StreamingCandidate } from './streamingCandidate'
import { WHISPER_REPLAY_WINDOW_MS, WhisperOnlyReplayEngine } from './whisperOnly'

const bookPositions = new Map(
  canonBooks
    .filter(({ canonId }) => canonId === 'PROTESTANT')
    .map(({ bookId, position }) => [bookId, position])
)
const englishAliases = new Map(bookAliases.aliases.map((row) => [row.normalisedAlias, row]))
const resolveBook: BookResolver = (book) => {
  const match = englishAliases.get(normalizeBookAlias(book))
  const bookNumber = match && bookPositions.get(match.bookId)
  return match && bookNumber ? { bookId: match.bookId, bookName: match.alias, bookNumber } : null
}

function verseReferences(text: string): Set<string> {
  const hits = parseEmbeddedSpokenReferences(text, resolveBook)
  return new Set(
    hits.flatMap((hit) =>
      hit.segments.every(({ start }) => start !== undefined) ? [hit.canonicalIds.join(',')] : []
    )
  )
}

const rowSchema = z.object({
  id: z.string().min(1),
  audio: z.string().min(1),
  language: z.string().min(1),
  cohort: z.string().min(1),
  reference: z.string().trim(),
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
  rtf?: number
  firstTextMs?: number
  firstUsefulMs?: number
  referenceWordCount?: number
  firstWordCorrect?: boolean
  lastWordCorrect?: boolean
  firstCorrectPrefixMs?: number
  firstCorrectScriptureMs?: number
  parsedReferenceMatches?: number
  expectedParsedReferences?: number
  unparsedScriptureAnnotations?: number
  falseParsedReferences?: string[]
  firstCorrectParsedReferenceMs?: number
  criticalSpans?: EnglishTextScore['criticalSpans']
  lastCommitMs?: number
  finalWorkMs?: number[]
  hybrid?: ReturnType<HybridReplayEngine['getStats']>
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
  utterances?: ZipformerFinalizationTrace[],
  paced = false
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
  let firstCorrectPrefixMs: number | undefined
  let firstCorrectScriptureMs: number | undefined
  let simulatedFinishMs = 0
  let simulatedStartMs = 0
  let frameStarted = 0
  const prefix = tokenize(clip.reference).slice(0, 2).join(' ')
  const scriptureSpans = clip.critical_spans.filter(({ kind }) => kind === 'scripture')
  const expectedReferences = new Set(
    scriptureSpans.flatMap(({ alternatives }) =>
      alternatives.flatMap((text) => [...verseReferences(text)])
    )
  )
  let firstCorrectParsedReferenceMs: number | undefined
  let lastCommitMs: number | undefined
  let committedRewrites = 0
  let maxFrameWorkMs = 0
  let frameWorkTotalMs = 0
  let partialRevisions = 0
  let previousPartial = ''
  let vadEnds = 0
  const displayDeltas: string[] = []
  const finalWorkMs: number[] = []
  const started = performance.now()
  const removeHypothesis = engine.onHypothesis((event) => {
    const elapsed = Math.max(0, frameEndMs - leadMs)
    firstTextMs ??= elapsed
    if (tokenize(event.text).length >= 2) firstUsefulMs ??= elapsed
    const previous = stabilizer.getSnapshot().retrieval.committedText
    const next = stabilizer.ingest(event)
    if (next && !next.retrieval.committedText.startsWith(previous)) committedRewrites++
    if (
      next &&
      (firstCorrectPrefixMs === undefined ||
        (firstCorrectScriptureMs === undefined && scriptureSpans.length > 0) ||
        (firstCorrectParsedReferenceMs === undefined && expectedReferences.size > 0))
    ) {
      const shown = `${next.retrieval.committedText} ${next.display.provisionalTail}`
      const words = tokenize(shown)
      const elapsedMs = Math.max(
        0,
        paced
          ? performance.now() - started - leadMs
          : simulatedStartMs + performance.now() - frameStarted - leadMs
      )
      if (prefix && firstCorrectPrefixMs === undefined && words.slice(0, 2).join(' ') === prefix) {
        firstCorrectPrefixMs = elapsedMs
      }
      if (
        firstCorrectScriptureMs === undefined &&
        scriptureSpans.length > 0 &&
        scoreCriticalSpans(words, scriptureSpans).some(({ correct }) => correct)
      ) {
        firstCorrectScriptureMs = elapsedMs
      }
      if (
        firstCorrectParsedReferenceMs === undefined &&
        expectedReferences.size > 0 &&
        [...verseReferences(shown)].some((id) => expectedReferences.has(id))
      ) {
        firstCorrectParsedReferenceMs = elapsedMs
      }
    }
    if (event.kind === 'final') {
      lastCommitMs =
        (paced ? performance.now() - started - leadMs : elapsed) - clip.duration_seconds * 1000
      if (paced) finalWorkMs.push(Math.max(0, performance.now() - started - event.windowEndMs))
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
  try {
    for (let i = 0; i < pcm.length; i += AUDIO_FRAME_TARGET_SAMPLES) {
      const frame = pcm.subarray(i, i + AUDIO_FRAME_TARGET_SAMPLES)
      frameEndMs = (i + frame.length) / samplesPerMs
      if (paced) {
        const waitMs = started + frameEndMs - performance.now()
        if (waitMs > 0) await delay(waitMs)
        else await yieldToIo()
      }
      simulatedStartMs = Math.max(frameEndMs, simulatedFinishMs)
      frameStarted = performance.now()
      gateway.pushFrame(frame, 1_000_000 + frameEndMs)
      if (engine instanceof WhisperOnlyReplayEngine && engine.hasPendingDecode())
        await engine.flush()
      if (engine instanceof HybridReplayEngine && !paced && engine.hasPendingDecode())
        await engine.flush()
      const frameWorkMs = performance.now() - frameStarted
      frameWorkTotalMs += frameWorkMs
      simulatedFinishMs = simulatedStartMs + frameWorkMs
      maxFrameWorkMs = Math.max(maxFrameWorkMs, frameWorkMs)
    }
    simulatedStartMs = Math.max(frameEndMs, simulatedFinishMs)
    frameStarted = performance.now()
    engine.notifySpeechEnd?.()
    if (engine instanceof WhisperOnlyReplayEngine && engine.hasPendingDecode()) await engine.flush()
    if (engine instanceof HybridReplayEngine && !paced) await engine.flush()
    if (!(engine instanceof WhisperOnlyReplayEngine) && !(engine instanceof HybridReplayEngine)) {
      await engine.flushPending?.()
    }
    frameWorkTotalMs += performance.now() - frameStarted
    if (engine instanceof HybridReplayEngine && paced) await engine.flush()
  } finally {
    removeEnd()
    removeHypothesis()
  }
  const computeMs = paced ? frameWorkTotalMs : performance.now() - started
  const text = stabilizer.getSnapshot().retrieval.committedText
  const referenceWords = tokenize(clip.reference)
  const committedWords = tokenize(text)
  const parsedReferences = expectedReferences.size ? [...verseReferences(text)] : []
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
    rtf: computeMs / (1000 * clip.duration_seconds),
    firstTextMs,
    firstUsefulMs,
    referenceWordCount: referenceWords.length,
    firstWordCorrect: referenceWords.length ? referenceWords[0] === committedWords[0] : undefined,
    lastWordCorrect: referenceWords.length
      ? referenceWords.at(-1) === committedWords.at(-1)
      : undefined,
    firstCorrectPrefixMs,
    firstCorrectScriptureMs,
    expectedParsedReferences: expectedReferences.size || undefined,
    unparsedScriptureAnnotations:
      scriptureSpans.filter(({ alternatives }) =>
        alternatives.every((text) => !verseReferences(text).size)
      ).length || undefined,
    parsedReferenceMatches: expectedReferences.size
      ? parsedReferences.filter((id) => expectedReferences.has(id)).length
      : undefined,
    falseParsedReferences: expectedReferences.size
      ? parsedReferences.filter((id) => !expectedReferences.has(id))
      : undefined,
    firstCorrectParsedReferenceMs,
    criticalSpans: scoreStage(text).criticalSpans,
    lastCommitMs,
    finalWorkMs: paced ? finalWorkMs : undefined,
    hybrid: engine instanceof HybridReplayEngine ? engine.getStats() : undefined,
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

async function desktopReplay(
  clips: Clip[],
  mode: Mode,
  hotwordsDir: string,
  trace = false,
  replayEngine?: TranscriptionEngine,
  paced = false,
  capture: {
    continuous?: boolean
    preRollMs?: number
    minSilenceMs?: number
    secondPassPackDirectory?: string
  } = {}
): Promise<ClipResult[]> {
  const utterances: ZipformerFinalizationTrace[] = []
  const engine =
    replayEngine ??
    new SherpaZipformerEngine({
      hotwordsDir,
      onFinalization: trace ? (utterance) => utterances.push(utterance) : undefined
    })
  const vad = new VadPipeline({ detector: new SileroVad(), preRollMs: capture.preRollMs })
  vad.configure({ enabled: !capture.continuous, minSilenceMs: capture.minSilenceMs })
  const gateway = new AudioCaptureGateway()
  gateway.setConsumer(vad.consumeFrame)
  vad.subscribePcm((pcm, timing) => engine.pushAudio(pcm16ToFloat32(pcm), timing))
  await engine.start(
    defaultTranscriptionConfig({
      performanceMode: normalizePerformanceMode(mode),
      ...(mode === 'low-power' ? { disableSecondPass: true } : {}),
      ...(isAsrPackId(engine.id)
        ? {
            backendId: engine.id,
            spokenLanguage: ASR_PACKS[engine.id].language,
            ...(capture.secondPassPackDirectory
              ? { secondPassPackDirectory: capture.secondPassPackDirectory }
              : {})
          }
        : {})
    })
  )
  try {
    const results: ClipResult[] = []
    for (const clip of clips) {
      utterances.length = 0
      results.push(await replay(clip, engine, gateway, vad, trace ? utterances : undefined, paced))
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
  corpusWordError?: number
  firstCorrectPrefixP95Ms?: number
  firstCorrectPrefixMissing?: number
  firstCorrectScriptureP95Ms?: number
  firstCorrectScriptureMissing?: number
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
  return [...groups].map(([group, entries]) => {
    const replayRows = entries.filter((row) => row.referenceWordCount !== undefined)
    const scriptureRows = replayRows.filter((row) =>
      row.criticalSpans?.some(({ kind }) => kind === 'scripture')
    )
    const refWords = replayRows.reduce((total, row) => total + row.referenceWordCount!, 0)
    return {
      group,
      clips: entries.length,
      meanClipWordError: mean(numbers(entries, 'wordError')),
      corpusWordError: refWords
        ? replayRows.reduce(
            (total, row) =>
              total +
              (row.referenceWordCount
                ? row.wordError! * row.referenceWordCount
                : tokenize(row.text).length),
            0
          ) / refWords
        : undefined,
      firstCorrectPrefixP95Ms: p95(numbers(replayRows, 'firstCorrectPrefixMs')),
      firstCorrectPrefixMissing: replayRows.length
        ? replayRows.filter((row) => row.firstCorrectPrefixMs === undefined).length
        : undefined,
      firstCorrectScriptureP95Ms: p95(numbers(scriptureRows, 'firstCorrectScriptureMs')),
      firstCorrectScriptureMissing: scriptureRows.length
        ? scriptureRows.filter((row) => row.firstCorrectScriptureMs === undefined).length
        : undefined,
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
    }
  })
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      manifest: { type: 'string' },
      out: { type: 'string' },
      'whisper-base': { type: 'string' },
      'asr-pack': { type: 'string' },
      'asr-pack-dir': { type: 'string' },
      'second-pass-parakeet-dir': { type: 'string' },
      gate: { type: 'boolean' },
      stages: { type: 'boolean' },
      'whisper-only': { type: 'boolean' },
      'whisper-small-en': { type: 'string' },
      'whisper-small-final-only': { type: 'boolean' },
      'whisper-cpp-server': { type: 'string' },
      'whisper-cpp-model': { type: 'string' },
      'whisper-cpp-context': { type: 'string', multiple: true },
      'whisper-cpp-threads': { type: 'string', default: '4' },
      'whisper-cpp-hop': { type: 'string', default: '2000' },
      'hybrid-deadline': { type: 'string', multiple: true },
      'whisper-cpp-gpu': { type: 'boolean' },
      paced: { type: 'boolean' },
      'skip-baselines': { type: 'boolean' },
      'streaming-model': { type: 'string', multiple: true },
      'streaming-beam': { type: 'string' },
      'streaming-hotwords': { type: 'string' },
      'streaming-continuous': { type: 'boolean' },
      'streaming-preroll-ms': { type: 'string' },
      'streaming-silence-ms': { type: 'string' },
      'streaming-threads': { type: 'string', default: '2' }
    }
  })
  if (!values.manifest || !values.out)
    throw new Error('Provide --manifest <manifest.jsonl> --out <report.json>')
  if (Boolean(values['whisper-cpp-server']) !== Boolean(values['whisper-cpp-model'])) {
    throw new Error('Provide both --whisper-cpp-server and --whisper-cpp-model')
  }
  if (values['whisper-small-final-only'] && !values['whisper-small-en']) {
    throw new Error('--whisper-small-final-only requires --whisper-small-en')
  }
  const pack = values['asr-pack']
  if (Boolean(pack) !== Boolean(values['asr-pack-dir']) || (pack && !isAsrPackId(pack)))
    throw new Error(
      'Provide --asr-pack <nemotron-en|nemotron-multi|qwen-mixed|parakeet-tdt-en> and --asr-pack-dir <verified-directory>'
    )
  if (!values['skip-baselines'] && !resolveWhisperSecondPassModelDir())
    throw new Error('Bundled Whisper Tiny English is required for the Balanced comparison')
  if (values['hybrid-deadline'] && !values['whisper-cpp-server']) {
    throw new Error('--hybrid-deadline requires --whisper-cpp-server and --whisper-cpp-model')
  }
  if (values['streaming-hotwords'] && !values['streaming-beam'])
    throw new Error('--streaming-hotwords requires --streaming-beam')
  const { clips, sha256 } = loadCorpus(values.manifest)
  const englishClips = clips.filter(({ language }) => /^en(?:-|$)/.test(language))
  if (!englishClips.length && (!values['skip-baselines'] || !(values['whisper-base'] || pack)))
    throw new Error(
      'Provide English clips or select --skip-baselines with --whisper-base or --asr-pack'
    )
  const temp = mkdtempSync(join(tmpdir(), 'versai-corpus-'))
  try {
    const runs: Record<string, ClipResult[]> = {}
    if (!values['skip-baselines']) {
      runs['zipformer-low-power'] = await desktopReplay(
        englishClips,
        'low-power',
        temp,
        false,
        undefined,
        values.paced
      )
      runs['zipformer-balanced'] = await desktopReplay(
        englishClips,
        'balanced',
        temp,
        false,
        undefined,
        values.paced
      )
    }
    if (values['whisper-only']) {
      const decoder = new WhisperSecondPassFinalizer()
      for (const hopMs of [1000, 2000]) {
        runs[`whisper-tiny-en-only-${hopMs}ms`] = await desktopReplay(
          englishClips,
          'balanced',
          temp,
          false,
          new WhisperOnlyReplayEngine(decoder, hopMs)
        )
      }
    }
    if (values['whisper-small-en']) {
      const decoder = new WhisperSecondPassFinalizer(resolve(values['whisper-small-en']))
      const finalOnly = values['whisper-small-final-only']
      const hopMs = finalOnly ? WHISPER_REPLAY_WINDOW_MS : 2000
      runs[finalOnly ? 'whisper-small-en-only-final' : 'whisper-small-en-only-2000ms'] =
        await desktopReplay(
          englishClips,
          'balanced',
          temp,
          false,
          new WhisperOnlyReplayEngine(decoder, hopMs)
        )
    }
    const sidecarResources: Record<
      string,
      { modelBytes: number; peakRssBytes?: number; gpuBackend?: string }
    > = {}
    if (values['whisper-cpp-server'] && values['whisper-cpp-model']) {
      const threads = Number(values['whisper-cpp-threads'])
      const hopMs = Number(values['whisper-cpp-hop'])
      if (!Number.isInteger(threads) || threads < 1)
        throw new Error('Invalid whisper.cpp thread count')
      for (const setting of values['whisper-cpp-context'] ?? ['default', '768']) {
        const context = setting === 'default' ? 'default' : Number(setting)
        if (
          context !== 'default' &&
          (!Number.isInteger(context) || context < 1 || context > 1500)
        ) {
          throw new Error(`Invalid whisper.cpp audio context ${setting}`)
        }
        const { backend, notes, modelDownloadBytes, peakRssBytes, gpuBackend } =
          await tryCreateWhisperCppBackend('benchmark', context, {
            serverPath: resolve(values['whisper-cpp-server']),
            modelPath: resolve(values['whisper-cpp-model']),
            threads,
            gpu: values['whisper-cpp-gpu']
          })
        if (!backend) throw new Error(notes.join('\n'))
        try {
          const decoder = {
            isAvailable: () => true,
            transcribe: (pcm: Float32Array) => backend.transcribeWindow(pcm, AUDIO_SAMPLE_RATE)
          }
          const candidates = values['hybrid-deadline']?.map((value) => {
            const deadline = Number(value)
            if (!Number.isInteger(deadline) || deadline < 0)
              throw new Error('Invalid hybrid deadline')
            return {
              id: `hybrid-ac-${setting}-deadline-${deadline}`,
              engine: new HybridReplayEngine(decoder.transcribe, deadline, { hotwordsDir: temp })
            }
          }) ?? [
            {
              id: `whisper-cpp-only-${hopMs}ms-ac-${setting}`,
              engine: new WhisperOnlyReplayEngine(decoder, hopMs)
            }
          ]
          for (const { id, engine } of candidates) {
            runs[id] = await desktopReplay(
              englishClips,
              'balanced',
              temp,
              false,
              engine,
              values.paced
            )
            sidecarResources[id] = {
              modelBytes: modelDownloadBytes,
              peakRssBytes: peakRssBytes?.(),
              gpuBackend
            }
          }
        } finally {
          await backend.stop()
        }
      }
    }
    for (const modelDir of values['streaming-model'] ?? []) {
      const id = basename(modelDir)
      const threads = Number(values['streaming-threads'])
      if (!Number.isInteger(threads) || threads < 1)
        throw new Error('Invalid streaming thread count')
      const readInteger = (
        flag: 'streaming-preroll-ms' | 'streaming-silence-ms' | 'streaming-beam',
        min: number
      ): number | undefined => {
        const value = values[flag]
        if (value === undefined) return undefined
        const number = Number(value)
        if (!value.trim() || !Number.isSafeInteger(number) || number < min)
          throw new Error(`Invalid --${flag}`)
        return number
      }
      const preRollMs = readInteger('streaming-preroll-ms', 0)
      const minSilenceMs = readInteger('streaming-silence-ms', 1)
      const beam = readInteger('streaming-beam', 2)
      const continuous = values['streaming-continuous']
      runs[id] = await desktopReplay(
        englishClips,
        'low-power',
        temp,
        false,
        new StreamingCandidate(
          id,
          modelDir,
          threads,
          beam,
          values['streaming-hotwords'] ? resolve(values['streaming-hotwords']) : undefined
        ),
        values.paced,
        { continuous, preRollMs, minSilenceMs }
      )
    }
    if (isAsrPackId(pack) && values['asr-pack-dir']) {
      const covered = clips.filter(({ language }) => {
        if (pack === 'nemotron-en' || pack === 'parakeet-tdt-en') return /^en(?:-|$)/.test(language)
        const tags = language.split('+').map((tag) => new Intl.Locale(tag).language)
        if (tags.length > 1) return tags.length === 2 && tags.includes('en') && tags.includes('zh')
        return ASR_PACKS[pack].capability.languages.includes(tags[0])
      })
      if (!covered.length) throw new Error('No matching clips for this transcription pack')
      const secondPassPackDirectory = values['second-pass-parakeet-dir']
        ? resolve(values['second-pass-parakeet-dir'])
        : undefined
      const runKey = secondPassPackDirectory ? `${pack}+parakeet-tdt-en` : pack
      runs[runKey] = await desktopReplay(
        covered,
        'quality',
        temp,
        false,
        new PackedAsrEngine(pack, resolve(values['asr-pack-dir'])),
        values.paced,
        secondPassPackDirectory ? { secondPassPackDirectory } : {}
      )
    }
    if (values.stages) {
      runs['zipformer-quality-before-qwen'] = await desktopReplay(
        englishClips,
        'quality',
        temp,
        true
      )
    }
    if (values['whisper-base']) {
      const model = resolve(values['whisper-base'])
      runs['whisper-base-offline-auto'] = offline(clips, model, 'auto')
      runs['whisper-base-offline-fixed'] = offline(clips, model, 'fixed')
    }
    const lowPower = runs['zipformer-low-power']
    const balanced = runs['zipformer-balanced']
    const paired = (balanced ?? []).map((row, i) => ({
      id: row.id,
      wordErrorDelta: row.wordError! - lowPower[i].wordError!
    }))
    if (!Object.keys(runs).length) throw new Error('Select at least one benchmark lane')
    const failures = Object.entries(runs).flatMap(([run, rows]) =>
      rows.flatMap((row) => {
        const issues: string[] = []
        if (row.droppedFrames) issues.push('dropped audio frames')
        if (row.committedRewrites) issues.push('committed transcript rewrites')
        if (
          isAsrPackId(pack) &&
          run === pack &&
          ASR_PACKS[pack].streaming &&
          row.rtf !== undefined &&
          row.rtf >= 1
        ) {
          issues.push(`RTF ${row.rtf.toFixed(3)} >= 1.0`)
        }
        return issues.map((issue) => `${run}/${row.id}: ${issue}`)
      })
    )
    for (const [run, rows] of Object.entries(runs)) {
      if (
        rows.some(({ referenceWordCount }) => referenceWordCount) &&
        rows.every(({ empty }) => empty)
      ) {
        failures.push(`${run}: all English transcripts were empty`)
      }
    }
    const staged = runs['zipformer-quality-before-qwen']
    if (staged && balanced) {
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
          paced: values.paced === true,
          streamingExperiment: values['streaming-model']?.length
            ? {
                continuous: values['streaming-continuous'] === true,
                preRollMs: values['streaming-preroll-ms'],
                minSilenceMs: values['streaming-silence-ms'],
                beam: values['streaming-beam'],
                hotwordsSha256: values['streaming-hotwords']
                  ? createHash('sha256')
                      .update(readFileSync(values['streaming-hotwords']))
                      .digest('hex')
                  : undefined
              }
            : undefined,
          maxProcessRssBytes: process.resourceUsage().maxRSS * 1024,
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
              { summary: summarize(rows), clips: rows, sidecarResources: sidecarResources[id] }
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
