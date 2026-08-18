import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DropOldestPcmQueue } from '../../../scripts/transcribe-spike/src/queue'
import { parseSpikeConfig } from '../../../scripts/transcribe-spike/src/schema'
import {
  localAgreement2,
  correctionChurn
} from '../../../scripts/transcribe-spike/src/policies/localAgreement2'
import { vadGate, vadGateHops } from '../../../scripts/transcribe-spike/src/policies/vadGate'
import { probeAlignAtt } from '../../../scripts/transcribe-spike/src/policies/alignAtt'
import { taggedWer, wordErrorRate } from '../../../scripts/transcribe-spike/src/wer'
import { FakeBackend } from '../../../scripts/transcribe-spike/src/runtimes/fake'
import { parseWhisperServerText } from '../../../scripts/transcribe-spike/src/runtimes/whisperCpp'
import {
  maybeTasksetPrefix,
  restrictionCoreCount
} from '../../../scripts/transcribe-spike/src/hardware'
import { runHarness } from '../../../scripts/transcribe-spike/src/harness'
import { runTwoTier } from '../../../scripts/transcribe-spike/src/twoTier'
import {
  encodeWavPcm16,
  synthesizeSermonShapedPcm
} from '../../../scripts/transcribe-spike/src/wav'
import { SAMPLE_RATE, type SpikeConfig } from '../../../scripts/transcribe-spike/src/schema'

let tmpSeq = 0

function writeTempWav(durationMs = 4000): { wav: string; ref: string } {
  const dir = join(tmpdir(), `vrs-134-${Date.now()}-${tmpSeq++}`)
  mkdirSync(dir, { recursive: true })
  const wav = join(dir, 'clip.wav')
  const ref = join(dir, 'ref.json')
  writeFileSync(wav, encodeWavPcm16(synthesizeSermonShapedPcm(durationMs)))
  writeFileSync(
    ref,
    JSON.stringify({
      text: 'Pastor James opened at First Baptist and read John 3:16 For God so loved the world',
      scripture: ['For God so loved the world'],
      properNouns: ['James', 'Baptist', 'John']
    })
  )
  return { wav, ref }
}

function baseConfig(overrides: Partial<SpikeConfig> = {}, durationMs = 4000): SpikeConfig {
  const { wav, ref } = writeTempWav(durationMs)
  return parseSpikeConfig({
    id: 'test-fake-la2',
    family: 'whisper',
    modelId: 'fake',
    runtime: 'fake',
    device: 'cpu',
    policy: 'local-agreement-2',
    chunkMs: 500,
    audioCtx: 'default',
    placement: 'main',
    queue: { capacityMs: 1500 },
    hardware: { tier: 'high', approximated: false },
    audioPath: wav,
    referencePath: ref,
    ...overrides
  })
}

describe('transcribe-spike harness', () => {
  it('drops oldest audio when the bounded queue overflows', () => {
    const q = new DropOldestPcmQueue(100)
    const first = new Float32Array(SAMPLE_RATE * 0.08).fill(1)
    const second = new Float32Array(SAMPLE_RATE * 0.08).fill(2)
    q.push(first)
    q.push(second)
    expect(q.stats.droppedChunks).toBeGreaterThan(0)
    expect(q.stats.droppedAudioMs).toBeGreaterThan(0)
    const snap = q.snapshot()
    expect(snap.every((s) => s === 2 || s === 1)).toBe(true)
    expect(snap[snap.length - 1]).toBe(2)
  })

  it('commits LocalAgreement-2 longest common prefix and counts later revisions', () => {
    expect(localAgreement2('for god so loved the', 'for god so loved the world')).toBe(
      'for god so loved the'
    )
    expect(correctionChurn('for god so loved', 'for god so hated')).toBeCloseTo(1 / 4)
  })

  it('VAD-gates decode-once at a pause after speech', () => {
    const speech = new Float32Array(512).fill(0.2)
    const silence = new Float32Array(512).fill(0)
    const during = vadGate(speech, false)
    expect(during.inSpeech).toBe(true)
    expect(during.shouldDecode).toBe(false)
    const pause = vadGate(silence, true)
    expect(pause.inSpeech).toBe(false)
    expect(pause.shouldDecode).toBe(true)
    const cycle = synthesizeSermonShapedPcm(2000)
    const hopped = vadGateHops(cycle, false)
    expect(hopped.shouldDecode).toBe(true)
  })

  it('reports separate WER for scripture quotes and proper nouns', () => {
    const hyp = 'pastor james opened john for god so loved the world'
    const wer = taggedWer(hyp, {
      text: 'Pastor James opened at First Baptist and read John 3:16 For God so loved the world',
      scripture: ['For God so loved the world'],
      properNouns: ['James', 'Baptist', 'John']
    })
    expect(wer.scripture).toBe(0)
    expect(wer.properNouns).toBeGreaterThan(0)
    expect(wordErrorRate('a b c', 'a b c')).toBe(0)
  })

  it('rejects unknown policies and AlignAtt on Moonshine', () => {
    expect(() => parseSpikeConfig({ id: 'x', family: 'whisper', policy: 'nope' })).toThrow()
    expect(() =>
      parseSpikeConfig({
        id: 'x',
        family: 'moonshine',
        modelId: 'm',
        runtime: 'fake',
        device: 'cpu',
        policy: 'alignatt',
        chunkMs: 500,
        audioCtx: 'default',
        placement: 'main',
        queue: { capacityMs: 1000 },
        hardware: { tier: 'high', approximated: false },
        audioPath: 'a.wav'
      })
    ).toThrow(/AlignAtt is not applicable/)
  })

  it('records AlignAtt as a capability gap rather than silently dropping the policy', () => {
    expect(probeAlignAtt('transformers-js').status).toBe('capability-gap')
    expect(probeAlignAtt('whisper-cpp').status).toBe('capability-gap')
  })

  it('loads the fake engine once and runs LocalAgreement-2 over a drop-oldest queue', async () => {
    const backend = new FakeBackend(
      'once',
      'Pastor James opened at First Baptist and read John 3:16 For God so loved the world'
    )
    const config = baseConfig()
    const { metrics } = await runHarness(config, { backend })
    expect(backend.loadCount()).toBe(1)
    expect(metrics.dropped.chunks).toBeGreaterThanOrEqual(0)
    expect(metrics.wer.scripture).toBeGreaterThanOrEqual(0)
    expect(metrics.status).toBe('ok')
  })

  it('does not decode AlignAtt windows when the runtime cannot expose attention', async () => {
    const { metrics, hypotheses } = await runHarness(
      baseConfig({ id: 'align', policy: 'alignatt' })
    )
    expect(metrics.alignAtt).toBe('capability-gap')
    expect(metrics.status).toBe('capability-gap')
    expect(metrics.alignAttGap).toMatch(/cross-attention/)
    expect(hypotheses).toHaveLength(0)
  })

  it('reports two-tier display latency and retrieval WER separately', async () => {
    const display = baseConfig({ id: 'display', policy: 'local-agreement-2', chunkMs: 500 })
    const retrieval = baseConfig({ id: 'retrieval', policy: 'vad-gated', chunkMs: 2000 })
    const metrics = await runTwoTier(display, retrieval)
    expect(metrics.consumers?.display.latencyMs).toBeDefined()
    expect(metrics.consumers?.retrieval.wer).toBeDefined()
  })

  it('marks missing native/ONNX runtimes as skipped-missing-model instead of inventing numbers', async () => {
    const cpp = await runHarness(
      baseConfig({ id: 'cpp', runtime: 'whisper-cpp', modelId: 'missing-ggml-not-installed.bin' })
    )
    expect(cpp.metrics.status).toBe('skipped-missing-model')
    expect(cpp.metrics.notes.join(' ')).toMatch(/packaging|binding|audio_ctx|missing/i)
  })

  it('marks sustained RTF at or above 1 as fail-rtf even without clocked playback', async () => {
    const backend = new FakeBackend('slow', 'one two three four five six', 300)
    const { metrics } = await runHarness(baseConfig({ id: 'slow-rtf', chunkMs: 250 }, 1000), {
      backend
    })
    expect(metrics.rtfSustained).toBeGreaterThanOrEqual(1)
    expect(metrics.status).toBe('fail-rtf')
  })

  it('VAD-gated 2000 ms chunks still decode when a pause sits inside the window', async () => {
    const { metrics, hypotheses } = await runHarness(
      baseConfig({ id: 'vad-2000', policy: 'vad-gated', chunkMs: 2000 })
    )
    expect(hypotheses.length).toBeGreaterThan(0)
    expect(metrics.status).toBe('ok')
  })

  it('VAD-gated decode flushes trailing speech at EOF even after an earlier pause', async () => {
    const { metrics, hypotheses } = await runHarness(
      baseConfig({ id: 'vad-eof', policy: 'vad-gated', chunkMs: 500 }, 3400)
    )
    expect(hypotheses.length).toBeGreaterThan(1)
    expect(metrics.notes.join(' ')).toMatch(/end-of-stream flush/)
  })

  it('clocked audio-to-update latency includes decode delay relative to audio time', async () => {
    const backend = new FakeBackend('late', 'one two three four five six', 40)
    const { metrics } = await runHarness(baseConfig({ id: 'clocked-lat', chunkMs: 200 }, 800), {
      backend,
      clocked: true
    })
    expect(metrics.latencyMs.p50).toBeGreaterThanOrEqual(20)
  }, 15000)

  it('parses whisper-server JSON and taskset prefixes', () => {
    expect(parseWhisperServerText({ text: '  Hello   world \n' })).toBe('Hello world')
    expect(maybeTasksetPrefix('taskset -c 0-1')).toEqual(['taskset', '-c', '0-1'])
    expect(restrictionCoreCount('taskset -c 0-5')).toBe(6)
    expect(maybeTasksetPrefix('rm -rf /')).toEqual([])
  })
})
