import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AudioCaptureGateway } from '../../../src/main/audio/audioCaptureGateway'
import { SileroVad } from '../../../src/main/audio/sileroVad'
import { VadPipeline } from '../../../src/main/audio/vadPipeline'
import { SherpaZipformerEngine } from '../../../src/main/transcription/sherpaZipformerEngine'
import { TranscriptStabilizer } from '../../../src/main/transcription/transcriptStabilizer'
import { floatToPcm16, pcm16ToFloat32 } from '../../../src/shared/audioPcm'
import { AUDIO_FRAME_TARGET_SAMPLES, AUDIO_SAMPLE_RATE } from '../../../src/shared/audioCapture'
import {
  defaultTranscriptionConfig,
  type TranscriptionHypothesis
} from '../../../src/shared/transcription'
import { decodeWavPcm16 } from '../../../scripts/transcribe-spike/src/wav'
import { tokenize, wordErrorRate } from '../../../scripts/transcribe-spike/src/wer'

const root = join(process.cwd(), 'scripts/transcribe-spike')
const reference = JSON.parse(readFileSync(join(root, 'testdata/references/jfk.json'), 'utf8')) as {
  text: string
}
const sampleMs = 1000 / AUDIO_SAMPLE_RATE
const frameMs = AUDIO_FRAME_TARGET_SAMPLES * sampleMs
const silenceMs = 2000

function fixturePcm(name = 'jfk.wav'): Int16Array {
  const { samples, sampleRate } = decodeWavPcm16(readFileSync(join(root, 'fixtures/speech', name)))
  expect(sampleRate).toBe(AUDIO_SAMPLE_RATE)
  return floatToPcm16(samples)
}

interface ReplayResult {
  finals: TranscriptionHypothesis[]
  text: string
  firstUsefulMs: number
  speechEndCount: number
  commitWorkMs: number[]
  commitRewrites: number
  computeRatio: number
  droppedFrames: number
  originMs: number
  secondClipStartMs: number
}

async function replay(
  mode: 'basic' | 'standard',
  firstClip = fixturePcm(),
  secondClip = firstClip
): Promise<ReplayResult> {
  const directory = mkdtempSync(join(tmpdir(), 'versai-transcription-replay-'))
  const engine = new SherpaZipformerEngine({ hotwordsDir: directory })
  const detector = new SileroVad()
  const vad = new VadPipeline({ detector })
  const gateway = new AudioCaptureGateway()
  const stabilizer = new TranscriptStabilizer({ policyId: 'streaming-direct' })
  const events: TranscriptionHypothesis[] = []
  const commitWorkMs: number[] = []
  let speechEndCount = 0
  let commitRewrites = 0
  gateway.setConsumer(vad.consumeFrame)
  vad.subscribePcm((pcm, timing) => engine.pushAudio(pcm16ToFloat32(pcm), timing))
  vad.subscribeEvents(({ type }) => {
    if (type !== 'speechEnd') return
    speechEndCount++
    const start = performance.now()
    engine.notifySpeechEnd()
    commitWorkMs.push(performance.now() - start)
  })
  engine.onHypothesis((event) => {
    events.push(event)
    const previous = stabilizer.getSnapshot().retrieval.committedText
    const next = stabilizer.ingest(event)
    if (next && !next.retrieval.committedText.startsWith(previous)) commitRewrites++
  })
  const gap = new Int16Array(silenceMs / sampleMs)
  const total = new Int16Array(3 * gap.length + firstClip.length + secondClip.length)
  total.set(firstClip, gap.length)
  total.set(secondClip, 2 * gap.length + firstClip.length)
  const originMs = 1_000_000
  try {
    await engine.start(
      defaultTranscriptionConfig({
        performanceMode: mode,
        ...(mode === 'basic' ? { disableSecondPass: true } : {})
      })
    )
    await engine.updateContext({ vocabulary: ['Americans'] })
    const start = performance.now()
    // Virtual capture clock. Native model work is timed independently of the audio clock.
    for (let i = 0; i < total.length; i += AUDIO_FRAME_TARGET_SAMPLES) {
      const frame = total.subarray(i, i + AUDIO_FRAME_TARGET_SAMPLES)
      gateway.pushFrame(frame, originMs + (i + frame.length) * sampleMs)
    }
    await engine.flushPending?.()
    const computeRatio = (performance.now() - start) / (total.length * sampleMs)
    const firstUseful = events.find((event) => tokenize(event.text).length >= 2)
    const finals = events.filter((event) => event.kind === 'final')
    return {
      finals,
      text: stabilizer.getSnapshot().retrieval.committedText,
      firstUsefulMs: (firstUseful?.windowEndMs ?? Infinity) - silenceMs,
      speechEndCount,
      commitWorkMs,
      commitRewrites,
      computeRatio,
      droppedFrames: gateway.getStats().droppedFrames,
      originMs,
      secondClipStartMs: silenceMs * 2 + firstClip.length * sampleMs
    }
  } finally {
    await engine.stop()
    rmSync(directory, { recursive: true, force: true })
  }
}

it.each(['basic', 'standard'] as const)(
  'enforces the bundled English replay rubric in %s mode',
  async (mode) => {
    const run = await replay(mode)
    const words = tokenize(run.text).join(' ')
    const expected = reference.text + ' ' + reference.text
    // A small regression smoke gate. Service-level thresholds need a held-out corpus.
    expect(wordErrorRate(expected, words)).toBeLessThanOrEqual(0.22)
    expect(words.match(/fellow americans/g)?.length ?? 0).toBeGreaterThanOrEqual(1)
    const [first, second] = [
      run.finals.filter((event) => event.windowEndMs < run.secondClipStartMs),
      run.finals.filter((event) => event.windowEndMs >= run.secondClipStartMs)
    ]
    for (const clip of [first, second]) {
      expect(
        wordErrorRate(reference.text, clip.map((event) => event.text).join(' '))
      ).toBeLessThanOrEqual(0.32)
    }
    expect(run.firstUsefulMs).toBeLessThanOrEqual(1800)
    expect(run.computeRatio).toBeLessThan(2)
    expect(Math.max(...run.commitWorkMs)).toBeLessThanOrEqual(1500)
    expect(run.speechEndCount).toBeGreaterThanOrEqual(2)
    expect(run.commitRewrites).toBe(0)
    expect(run.droppedFrames).toBe(0)
    expect(new Set(run.finals.map(({ utteranceId }) => utteranceId)).size).toBe(run.finals.length)
    const last = run.finals.at(-1)!
    expect(last.windowEndMs).toBeGreaterThan(run.secondClipStartMs)
    expect(last.capturedEndMs).toBeCloseTo(run.originMs + last.windowEndMs, 0)
    expect(last.capturedStartMs).toBeLessThan(last.capturedEndMs!)
    const isolated = process.env.VERSAI_ASR_ISOLATED_REPLAY === '1'
    if (isolated) {
      // Hosted CI measures native wall time on variable CPU allocations.
      // Keep this smoke budget separate from the packaged-app latency target.
      expect(Math.max(...run.commitWorkMs)).toBeLessThanOrEqual(650)
      expect(run.computeRatio).toBeLessThan(1)
    }
    console.info('Live transcription replay', {
      mode,
      wordErrorRate: wordErrorRate(expected, words),
      firstUsefulMs: run.firstUsefulMs,
      maxSpeechEndWorkMs: Math.max(...run.commitWorkMs),
      computeRatio: run.computeRatio,
      frameMs
    })
  },
  30_000
)

it.each(['basic', 'standard'] as const)(
  'keeps the same words with either clip order in %s mode',
  async (mode) => {
    const concord = fixturePcm('clip-order/concord.wav')
    const hawkeye = fixturePcm('clip-order/hawkeye.wav')
    const forward = await replay(mode, concord, hawkeye)
    const reverse = await replay(mode, hawkeye, concord)

    function wordsByClip(run: ReplayResult): [string, string] {
      const first: string[] = []
      const second: string[] = []
      for (const event of run.finals) {
        expect(event.capturedStartMs).toBeCloseTo(run.originMs + event.windowStartMs, 0)
        expect(event.capturedEndMs).toBeCloseTo(run.originMs + event.windowEndMs, 0)
        const clipStart =
          event.windowEndMs < run.secondClipStartMs ? silenceMs : run.secondClipStartMs
        const destination = clipStart === silenceMs ? first : second
        expect(event.windowStartMs).toBeGreaterThanOrEqual(clipStart - 400)
        destination.push(...tokenize(event.text))
      }
      return [first.join(' '), second.join(' ')]
    }

    const [concordForward, hawkeyeForward] = wordsByClip(forward)
    const [hawkeyeReverse, concordReverse] = wordsByClip(reverse)
    expect(concordForward).toBe(concordReverse)
    expect(hawkeyeForward).toBe(hawkeyeReverse)
    expect(concordForward).toMatch(/\btents$/)
    expect(hawkeyeForward).toMatch(/\bincur$/)
    expect(hawkeyeForward).not.toMatch(/\btents\b/)
    expect(concordForward).not.toMatch(/\bincur\b/)
  },
  60_000
)

it('rejects duplicate and stale revisions and only polishes the selected repeated line', () => {
  const stabilizer = new TranscriptStabilizer({ policyId: 'streaming-direct' })
  const line = {
    text: 'Amazing grace',
    kind: 'final',
    audioTimeMs: 2000,
    wallTimeMs: 0,
    backendId: 'test',
    profileId: 'test',
    hypothesisContract: 'streaming-incremental',
    windowStartMs: 0,
    windowEndMs: 2000,
    hopMs: 20,
    utteranceId: 'first',
    revision: 2
  } satisfies TranscriptionHypothesis
  stabilizer.ingest(line)
  expect(stabilizer.ingest(line)).toBeNull()
  expect(stabilizer.ingest({ ...line, kind: 'partial', revision: 1 })).toBeNull()
  const repeated = stabilizer.ingest({ ...line, utteranceId: 'second' })!
  const polished = stabilizer.applyDisplayPolish(
    'Amazing grace',
    'Amazing grace.',
    repeated.revision!
  )
  expect(polished?.display.committedText).toBe('Amazing grace Amazing grace.')
  expect(polished?.retrieval.committedText).toBe('Amazing grace Amazing grace')
  stabilizer.reset()
  stabilizer.ingest(line)
  expect(
    stabilizer.applyDisplayPolish('Amazing grace', 'Amazing grace.', repeated.revision!)
  ).toBeNull()
})
