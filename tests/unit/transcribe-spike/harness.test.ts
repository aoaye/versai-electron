import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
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
import { probePrefixRollback } from '../../../scripts/transcribe-spike/src/policies/prefixRollback'
import { buildPlatformTable } from '../../../scripts/transcribe-spike/src/platformTable'
import {
  taggedWer,
  wordErrorRate,
  compareContextAb
} from '../../../scripts/transcribe-spike/src/wer'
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

  it('parses every covering-matrix config object', () => {
    const matrix = JSON.parse(
      readFileSync('scripts/transcribe-spike/configs/covering-matrix.json', 'utf8')
    ) as { configs: unknown[] }
    expect(matrix.configs.length).toBeGreaterThan(10)
    for (const row of matrix.configs) {
      expect(() => parseSpikeConfig(row)).not.toThrow()
    }
  })

  it('parses the whisper.cpp base and quantized-small size probe', () => {
    const matrix = JSON.parse(
      readFileSync('scripts/transcribe-spike/configs/whispercpp-sizes.json', 'utf8')
    ) as { configs: unknown[] }
    expect(matrix.configs).toHaveLength(4)
    const ids = matrix.configs.map((row) => parseSpikeConfig(row).id)
    expect(ids).toEqual([
      'runtime-whispercpp-base-la2-500',
      'runtime-whispercpp-base-la2-2000-ctx-768',
      'runtime-whispercpp-small-q5_1-la2-500',
      'runtime-whispercpp-small-q5_1-la2-2000-ctx-768'
    ])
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

  it('reports separate WER for sung lyrics, BGM, ad-libs, and spoken-to-sung tags', () => {
    const wer = taggedWer('lets stand and sing amazing grace hallelujah', {
      text: 'Lets stand and sing Amazing Grace how sweet the sound then the band came in and she ad-libbed Hallelujah',
      scripture: [],
      properNouns: ['Amazing Grace'],
      sungLyrics: ['Amazing Grace how sweet the sound'],
      singingWithBgm: ['the band came in'],
      adLibs: ['Hallelujah'],
      spokenToSung: ['Lets stand and sing Amazing Grace']
    })
    expect(wer.adLibs).toBe(0)
    expect(wer.sungLyrics).toBeGreaterThan(0)
    expect(wer.singingWithBgm).toBe(1)
    expect(wer.spokenToSung).toBeGreaterThanOrEqual(0)
  })

  it('reports recovered terms and false insertions for context A/B', () => {
    const reference = {
      text: 'Pastor James opened at First Baptist',
      scripture: [],
      properNouns: ['Baptist']
    }
    const ab = compareContextAb(
      reference,
      'Pastor James opened at First',
      'Pastor James opened at First Baptist Amazing Grace',
      'Baptist Amazing Grace'
    )
    expect(ab.recovered).toContain('baptist')
    expect(ab.falseInsertions).toEqual(expect.arrayContaining(['amazing', 'grace']))
  })

  it('records Qwen MLX as a capability gap on non-Apple hosts rather than inventing numbers', async () => {
    const { metrics, hypotheses } = await runHarness(
      baseConfig({
        id: 'qwen-mlx',
        family: 'qwen',
        runtime: 'qwen-mlx',
        policy: 'rolling-window',
        modelId: 'Qwen/Qwen3-ASR-0.6B-hf'
      })
    )
    expect(metrics.status).toBe('capability-gap')
    expect(metrics.notes.join(' ')).toMatch(/Apple Silicon|capability-gap|MLX/i)
    expect(hypotheses).toHaveLength(0)
    expect(metrics.packagedRuntimeBytes).toBeGreaterThanOrEqual(0)
    expect(metrics.readiness.coldLoadMs).toBeGreaterThanOrEqual(0)
  })

  it('classifies official Qwen prefix-rollback streaming as a capability gap, not bounded streaming', async () => {
    expect(probePrefixRollback('qwen-pytorch').status).toBe('capability-gap')
    const { metrics, hypotheses } = await runHarness(
      baseConfig({
        id: 'qwen-prefix',
        family: 'qwen',
        runtime: 'qwen-pytorch',
        policy: 'prefix-rollback',
        modelId: 'Qwen/Qwen3-ASR-0.6B-hf'
      })
    )
    expect(metrics.status).toBe('capability-gap')
    expect(metrics.notes.join(' ')).toMatch(/vLLM|prefix rollback|re-decode/i)
    expect(hypotheses).toHaveLength(0)
  })

  it('rejects AlignAtt on Qwen3-ASR', () => {
    expect(() =>
      parseSpikeConfig({
        id: 'x',
        family: 'qwen',
        modelId: 'Qwen/Qwen3-ASR-0.6B-hf',
        runtime: 'qwen-pytorch',
        device: 'cpu',
        policy: 'alignatt',
        chunkMs: 500,
        audioCtx: 'default',
        placement: 'main',
        queue: { capacityMs: 1000 },
        hardware: { tier: 'high', approximated: false },
        audioPath: 'a.wav'
      })
    ).toThrow(/AlignAtt is not applicable to Qwen/)
  })

  it('emits cold-load, warm-up, first-hypothesis, accelerator, and packaged size on the fake path', async () => {
    const { metrics } = await runHarness(baseConfig({ id: 'readiness' }))
    expect(metrics.readiness.warmupMs).toBeGreaterThanOrEqual(0)
    expect(metrics.readiness.coldStartToFirstHypothesisMs).toBeGreaterThanOrEqual(
      metrics.readiness.firstHypothesisMs
    )
    expect(metrics.accelerator).toMatch(/cpu|cuda|mlx/i)
    expect(typeof metrics.packagedRuntimeBytes).toBe('number')
    expect(metrics.wer.sungLyrics).toBe(0)
  })

  it('recovers a dropped proper noun from context and inserts bait terms', async () => {
    const off = await runHarness(
      baseConfig(
        {
          id: 'ctx-off',
          contextPairId: 'scripture-hotword',
          policy: 'rolling-window',
          queue: { capacityMs: 4000 }
        },
        4000
      )
    )
    const on = await runHarness(
      baseConfig(
        {
          id: 'ctx-on',
          contextPairId: 'scripture-hotword',
          contextPrompt: 'Baptist Amazing Grace',
          policy: 'rolling-window',
          queue: { capacityMs: 4000 }
        },
        4000
      )
    )
    const ref = {
      text: 'Pastor James opened at First Baptist and read John 3:16 For God so loved the world',
      scripture: ['For God so loved the world'],
      properNouns: ['James', 'Baptist', 'John']
    }
    const ab = compareContextAb(
      ref,
      off.metrics.finalText,
      on.metrics.finalText,
      'Baptist Amazing Grace'
    )
    expect(off.metrics.finalText.toLowerCase()).not.toMatch(/baptist/)
    expect(on.metrics.finalText.toLowerCase()).toMatch(/baptist/)
    expect(ab.recovered).toContain('baptist')
    expect(ab.falseInsertions.length).toBeGreaterThan(0)
  })

  it('fails the Qwen gate when a persistent engine returns no hypothesis', async () => {
    const backend = {
      id: 'empty-qwen',
      load: async (): Promise<void> => undefined,
      transcribeWindow: async (): Promise<string> => '',
      stop: async (): Promise<void> => undefined
    }
    const { metrics } = await runHarness(
      baseConfig({
        id: 'qwen-empty',
        family: 'qwen',
        policy: 'rolling-window',
        modelId: 'Qwen/Qwen3-ASR-0.6B-hf'
      }),
      { backend }
    )
    expect(metrics.status).toBe('fail-gate')
    expect(metrics.finalText).toBe('')
    expect(metrics.notes.join(' ')).toMatch(/no usable hypothesis/)
  })

  it('keeps the last non-empty rolling-window hypothesis when a later decode is empty', async () => {
    let calls = 0
    const backend = {
      id: 'wipe',
      load: async (): Promise<void> => undefined,
      transcribeWindow: async (): Promise<string> => {
        calls += 1
        if (calls <= 1) return ''
        if (calls === 2) return 'hello world'
        return ''
      },
      stop: async (): Promise<void> => undefined
    }
    const { metrics } = await runHarness(
      baseConfig({ id: 'keep-last', policy: 'rolling-window', chunkMs: 500 }, 1200),
      { backend }
    )
    expect(metrics.finalText).toMatch(/hello world/)
    expect(metrics.status).toBe('ok')
  })

  it('prefers the Qwen rolling fail-gate row over a one-shot ok in the platform table', () => {
    const table = buildPlatformTable([
      {
        configId: 'family-qwen-pytorch-gate',
        status: 'ok',
        rtfSustained: 0.28,
        latencyMs: { p50: 0, p95: 0 },
        wer: {
          all: 0,
          scripture: 0,
          properNouns: 0,
          sungLyrics: 0,
          singingWithBgm: 0,
          adLibs: 0,
          spokenToSung: 0
        },
        correctionChurn: 0,
        peakRssBytes: 0,
        cpuPct: 0,
        modelDownloadBytes: 0,
        packagedRuntimeBytes: 0,
        dropped: { chunks: 0, audioMs: 0, bytes: 0 },
        alignAtt: 'not-applicable',
        readiness: {
          coldLoadMs: 5000,
          warmupMs: 0,
          firstHypothesisMs: 0,
          coldStartToFirstHypothesisMs: 5000
        },
        accelerator: 'cpu',
        finalText: 'ok',
        notes: []
      },
      {
        configId: 'family-qwen-pytorch-rolling-500',
        status: 'fail-gate',
        rtfSustained: 3.1,
        latencyMs: { p50: 0, p95: 0 },
        wer: {
          all: 0,
          scripture: 0,
          properNouns: 0,
          sungLyrics: 0,
          singingWithBgm: 0,
          adLibs: 0,
          spokenToSung: 0
        },
        correctionChurn: 0,
        peakRssBytes: 0,
        cpuPct: 0,
        modelDownloadBytes: 0,
        packagedRuntimeBytes: 0,
        dropped: { chunks: 0, audioMs: 0, bytes: 0 },
        alignAtt: 'not-applicable',
        readiness: {
          coldLoadMs: 5000,
          warmupMs: 0,
          firstHypothesisMs: 0,
          coldStartToFirstHypothesisMs: 5000
        },
        accelerator: 'cpu',
        finalText: 'ok',
        notes: []
      }
    ])
    const qwen = table.find((row) => row.runtime.includes('PyTorch'))
    expect(qwen?.linux).toMatch(/fail-gate/)
    expect(qwen?.linux).toMatch(/rolling/)
  })

  it('builds a Windows/macOS/Linux capability table without inventing OS numbers', () => {
    const table = buildPlatformTable([])
    expect(table).toHaveLength(5)
    expect(table.some((row) => row.runtime.includes('MLX'))).toBe(true)
    expect(table.find((row) => row.runtime.includes('MLX'))?.windows).toMatch(/capability-gap/)
    expect(table.find((row) => row.runtime.includes('transformers-js'))?.macos).toMatch(
      /unmeasured/
    )
  })
})
