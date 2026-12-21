import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AUDIO_SAMPLE_RATE } from '../../../src/shared/audioCapture'
import {
  acceptInferenceObservation,
  inferenceChecks,
  recordInference,
  updateInferenceMetrics
} from '../../../src/main/ml/inferenceDiagnostics'
import * as inferenceProvider from '../../../src/main/ml/inferenceProvider'
import {
  findLowestEnergyCut,
  normalizePeakGain,
  PARAKEET_DEFAULT_NUM_THREADS,
  PARAKEET_GAIN_CAP,
  PARAKEET_SILENCE_WINDOW_MAX_S,
  ParakeetOfflineDecoder,
  splitAudioAtSilenceValleys
} from '../../../src/main/transcription/parakeetOfflineDecoder'

function makeFixtureDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'versai-parakeet-test-'))
  for (const name of ['encoder.int8.onnx', 'decoder.int8.onnx', 'joiner.int8.onnx', 'tokens.txt']) {
    writeFileSync(join(dir, name), 'stub')
  }
  return dir
}

describe('ParakeetOfflineDecoder & audio prep helpers', () => {
  describe('splitAudioAtSilenceValleys', () => {
    it('returns clips <= 18 s untouched as a single chunk', () => {
      const short10s = new Float32Array(10 * AUDIO_SAMPLE_RATE).fill(0.2)
      const exact18s = new Float32Array(18 * AUDIO_SAMPLE_RATE).fill(0.2)
      expect(splitAudioAtSilenceValleys(short10s)).toEqual([short10s])
      expect(splitAudioAtSilenceValleys(exact18s)).toEqual([exact18s])
    })

    it('splits audio > 18 s at the lowest-energy silence valley in [11 s, 18 s] and never exceeds 18 s', () => {
      // 25 s clip with speech amplitude 0.4 everywhere except a 200 ms silence valley at 14.0–14.2 s
      const total = 25 * AUDIO_SAMPLE_RATE
      const samples = new Float32Array(total).fill(0.4)
      const silenceStart = Math.round(14.0 * AUDIO_SAMPLE_RATE)
      const silenceEnd = Math.round(14.2 * AUDIO_SAMPLE_RATE)
      samples.fill(0, silenceStart, silenceEnd)

      const chunks = splitAudioAtSilenceValleys(samples)
      expect(chunks.length).toBe(2)
      const maxSamples = PARAKEET_SILENCE_WINDOW_MAX_S * AUDIO_SAMPLE_RATE
      for (const chunk of chunks) {
        expect(chunk.length).toBeLessThanOrEqual(maxSamples)
      }
      // First chunk cut must land inside the [14.0 s, 14.2 s] silence valley
      expect(chunks[0].length).toBeGreaterThanOrEqual(silenceStart)
      expect(chunks[0].length).toBeLessThanOrEqual(silenceEnd)
      expect(chunks[0].length + chunks[1].length).toBe(total)
    })

    it('handles long > 69 s and all-silence audio without exceeding 18 s per chunk', () => {
      const silence75s = new Float32Array(75 * AUDIO_SAMPLE_RATE)
      const chunks = splitAudioAtSilenceValleys(silence75s)
      const maxSamples = PARAKEET_SILENCE_WINDOW_MAX_S * AUDIO_SAMPLE_RATE
      expect(chunks.length).toBeGreaterThanOrEqual(5)
      let totalLen = 0
      for (const chunk of chunks) {
        expect(chunk.length).toBeGreaterThan(0)
        expect(chunk.length).toBeLessThanOrEqual(maxSamples)
        totalLen += chunk.length
      }
      expect(totalLen).toBe(silence75s.length)
    })
  })

  describe('findLowestEnergyCut (VRS-356)', () => {
    it('picks the midpoint of the lowest-energy 40 ms frame within custom [8 s, 12 s] bounds', () => {
      const samples = new Float32Array(13 * AUDIO_SAMPLE_RATE).fill(0.3)
      const dipStart = Math.round(9.5 * AUDIO_SAMPLE_RATE)
      const dipEnd = Math.round(9.6 * AUDIO_SAMPLE_RATE)
      samples.fill(0, dipStart, dipEnd)

      const cut = findLowestEnergyCut(samples, AUDIO_SAMPLE_RATE, {
        minSamples: 8 * AUDIO_SAMPLE_RATE,
        maxSamples: 12 * AUDIO_SAMPLE_RATE
      })
      expect(cut).toBeGreaterThanOrEqual(dipStart)
      expect(cut).toBeLessThanOrEqual(dipEnd)
    })

    it('handles flat amplitude and invalid sampleRate safely', () => {
      const flat = new Float32Array(13 * AUDIO_SAMPLE_RATE).fill(0.2)
      const cut = findLowestEnergyCut(flat, AUDIO_SAMPLE_RATE, {
        minSamples: 8 * AUDIO_SAMPLE_RATE,
        maxSamples: 12 * AUDIO_SAMPLE_RATE
      })
      expect(cut).toBeGreaterThanOrEqual(8 * AUDIO_SAMPLE_RATE)
      expect(cut).toBeLessThanOrEqual(12 * AUDIO_SAMPLE_RATE)
      expect(
        findLowestEnergyCut(flat, 0, {
          minSamples: 8 * AUDIO_SAMPLE_RATE,
          maxSamples: 12 * AUDIO_SAMPLE_RATE
        })
      ).toBe(flat.length)
      expect(
        findLowestEnergyCut(new Float32Array(400).fill(0.2), AUDIO_SAMPLE_RATE, {
          minSamples: 100,
          maxSamples: 500,
          frameMs: 40
        })
      ).toBe(400)
    })
  })

  describe('normalizePeakGain', () => {
    it('leaves zero, very quiet (<= 0.02), and loud (>= 0.75) inputs untouched', () => {
      const zero = new Float32Array([0, 0, 0])
      const noiseFloor = new Float32Array([0.01, -0.015, 0.02])
      const loud = new Float32Array([0.75, -0.5, 0.2])
      const louder = new Float32Array([0.9, -0.8])
      expect(normalizePeakGain(zero)).toBe(zero)
      expect(normalizePeakGain(noiseFloor)).toBe(noiseFloor)
      expect(normalizePeakGain(loud)).toBe(loud)
      expect(normalizePeakGain(louder)).toBe(louder)
    })

    it('scales quiet input (peak 0.03) with 5x cap and peak 0.25 to 0.85 without mutating input', () => {
      const quiet = new Float32Array([0.03, -0.015, 0])
      const quietNorm = normalizePeakGain(quiet)
      expect(quietNorm).not.toBe(quiet)
      expect(quiet[0]).toBeCloseTo(0.03, 5) // input not mutated
      expect(quietNorm[0]).toBeCloseTo(0.03 * PARAKEET_GAIN_CAP, 5)

      const mid = new Float32Array([0.25, -0.125])
      const midNorm = normalizePeakGain(mid)
      expect(midNorm[0]).toBeCloseTo(0.85, 5)
      expect(midNorm[1]).toBeCloseTo(-0.425, 5)
    })

    it('replaces non-finite values with 0 safely', () => {
      const dirty = new Float32Array([Number.NaN, 0.25, Number.POSITIVE_INFINITY])
      const cleaned = normalizePeakGain(dirty)
      expect(cleaned[0]).toBe(0)
      expect(cleaned[1]).toBeCloseTo(0.85, 5)
      expect(cleaned[2]).toBe(0)
    })
  })

  describe('ParakeetOfflineDecoder', () => {
    let fixtureDir: string

    beforeEach(() => {
      fixtureDir = makeFixtureDir()
    })

    afterEach(() => {
      rmSync(fixtureDir, { recursive: true, force: true })
    })

    it('reports unavailable when directory is missing or incomplete', async () => {
      const missing = new ParakeetOfflineDecoder(null)
      expect(missing.isAvailable()).toBe(false)
      await expect(missing.transcribe(new Float32Array(16000).fill(0.2))).resolves.toBe('')

      const emptyDir = mkdtempSync(join(tmpdir(), 'versai-parakeet-empty-'))
      try {
        const incomplete = new ParakeetOfflineDecoder(emptyDir)
        expect(incomplete.isAvailable()).toBe(false)
      } finally {
        rmSync(emptyDir, { recursive: true, force: true })
      }
    })

    it('configures nemo_transducer with 4 threads, serializes decodeAsync, and updates diagnostics', async () => {
      const configs: Record<string, unknown>[] = []
      let inFlight = 0
      let maxInFlight = 0
      const decodeAsync = jest.fn(async () => {
        inFlight++
        maxInFlight = Math.max(maxInFlight, inFlight)
        await new Promise((r) => setTimeout(r, 15))
        inFlight--
        return { text: '[Music] In the beginning' }
      })
      const acceptWaveform = jest.fn()
      const mockModule = {
        OfflineRecognizer: jest.fn((cfg: Record<string, unknown>) => {
          configs.push(cfg)
          return {
            createStream: () => ({ acceptWaveform }),
            decodeAsync
          }
        })
      }

      const decoder = new ParakeetOfflineDecoder(fixtureDir, { sherpaModule: mockModule })
      expect(decoder.isAvailable()).toBe(true)
      expect(configs[0]).toMatchObject({
        modelConfig: {
          numThreads: PARAKEET_DEFAULT_NUM_THREADS,
          modelType: 'nemo_transducer'
        }
      })

      const pcm = new Float32Array(AUDIO_SAMPLE_RATE).fill(0.03)
      const [first, second] = await Promise.all([decoder.transcribe(pcm), decoder.transcribe(pcm)])
      expect(first).toBe('In the beginning')
      expect(second).toBe('In the beginning')
      expect(maxInFlight).toBe(1) // serialized queue
      expect(acceptWaveform.mock.calls[0][0].samples[0]).toBeCloseTo(0.15, 5) // peak-normalized 5x
      expect(decoder.getDiagnostics()).toMatchObject({
        numThreads: 4,
        modelDir: fixtureDir
      })
      expect(decoder.getDiagnostics().lastRtf).not.toBeNull()
      decoder.dispose()
      expect(decoder.isAvailable()).toBe(false)
    })

    it('aborts remaining chunks when AbortSignal fires mid-clip', async () => {
      const controller = new AbortController()
      const decodeAsync = jest.fn(async () => {
        controller.abort()
        return { text: 'first chunk' }
      })
      const mockModule = {
        OfflineRecognizer: jest.fn(() => ({
          createStream: () => ({ acceptWaveform: jest.fn() }),
          decodeAsync
        }))
      }
      const decoder = new ParakeetOfflineDecoder(fixtureDir, { sherpaModule: mockModule })
      const pcm25s = new Float32Array(25 * AUDIO_SAMPLE_RATE).fill(0.3)
      const result = await decoder.transcribe(pcm25s, AUDIO_SAMPLE_RATE, controller.signal)
      expect(result).toBe('')
      expect(decodeAsync).toHaveBeenCalledTimes(1)
      decoder.dispose()
    })

    it('falls back from GPU to CPU via SherpaModel.runAsync on decodeAsync rejection', async () => {
      const origCreateSherpaModel = inferenceProvider.createSherpaModel
      const spy = jest
        .spyOn(inferenceProvider, 'createSherpaModel')
        .mockImplementation((model, create) => origCreateSherpaModel(model, create, 'dml'))
      try {
        const providers: string[] = []
        const mockModule = {
          OfflineRecognizer: jest.fn((cfg: Record<string, unknown>) => {
            const provider = (cfg.modelConfig as { provider: string }).provider
            providers.push(provider)
            return {
              createStream: () => ({ acceptWaveform: jest.fn() }),
              decodeAsync: jest.fn(async () => {
                if (provider === 'directml') throw new Error('dml async decode failed')
                return { text: 'recovered on cpu' }
              })
            }
          })
        }
        const decoder = new ParakeetOfflineDecoder(fixtureDir, { sherpaModule: mockModule })
        const text = await decoder.transcribe(new Float32Array(AUDIO_SAMPLE_RATE).fill(0.3))
        expect(text).toBe('recovered on cpu')
        expect(providers).toEqual(['directml', 'cpu'])
        expect(spy).toHaveBeenCalledTimes(1)
        decoder.dispose()
      } finally {
        spy.mockRestore()
      }
    })

    it('joins multi-chunk (> 18 s) transcripts and skips all-zero silence chunks', async () => {
      const decodeAsync = jest
        .fn()
        .mockResolvedValueOnce({ text: 'First part.' })
        .mockResolvedValueOnce({ text: 'Second part.' })
      const mockModule = {
        OfflineRecognizer: jest.fn(() => ({
          createStream: () => ({ acceptWaveform: jest.fn() }),
          decodeAsync
        }))
      }
      const decoder = new ParakeetOfflineDecoder(fixtureDir, { sherpaModule: mockModule })
      // 38 s clip: first 25 s active speech with silence valley at 14 s, last 13 s pure silence
      const pcm = new Float32Array(38 * AUDIO_SAMPLE_RATE)
      pcm.fill(0.3, 0, 14 * AUDIO_SAMPLE_RATE)
      pcm.fill(0.3, Math.round(14.2 * AUDIO_SAMPLE_RATE), 25 * AUDIO_SAMPLE_RATE)
      const text = await decoder.transcribe(pcm)
      expect(text).toBe('First part. Second part.')
      expect(decodeAsync).toHaveBeenCalledTimes(2)
      decoder.dispose()
    })

    it('returns empty without updating lastRtf when single-chunk decode is aborted or disposed mid-flight', async () => {
      let releaseFirst!: () => void
      let releaseSecond!: () => void
      const decodeAsync = jest
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise<{ text: string }>((resolve) => {
              releaseFirst = () => resolve({ text: 'should be aborted' })
            })
        )
        .mockImplementationOnce(
          () =>
            new Promise<{ text: string }>((resolve) => {
              releaseSecond = () => resolve({ text: 'should be disposed' })
            })
        )
      const mockModule = {
        OfflineRecognizer: jest.fn(() => ({
          createStream: () => ({ acceptWaveform: jest.fn() }),
          decodeAsync
        }))
      }
      const decoder = new ParakeetOfflineDecoder(fixtureDir, { sherpaModule: mockModule })
      const pcm = new Float32Array(AUDIO_SAMPLE_RATE).fill(0.3)

      const controller = new AbortController()
      const p1 = decoder.transcribe(pcm, AUDIO_SAMPLE_RATE, controller.signal)
      await new Promise((r) => setTimeout(r, 5))
      controller.abort()
      releaseFirst()
      await expect(p1).resolves.toBe('')
      expect(decoder.getDiagnostics().lastRtf).toBeNull()

      const p2 = decoder.transcribe(pcm)
      await new Promise((r) => setTimeout(r, 5))
      decoder.dispose()
      releaseSecond()
      await expect(p2).resolves.toBe('')
      expect(decoder.getDiagnostics().lastRtf).toBeNull()
    })

    it('catches CPU decodeAsync errors and resolves to empty string instead of rejecting', async () => {
      const origCreateSherpaModel = inferenceProvider.createSherpaModel
      const spy = jest
        .spyOn(inferenceProvider, 'createSherpaModel')
        .mockImplementation((model, create) => origCreateSherpaModel(model, create, 'cpu'))
      try {
        const mockModule = {
          OfflineRecognizer: jest.fn(() => ({
            createStream: () => ({ acceptWaveform: jest.fn() }),
            decodeAsync: jest.fn().mockRejectedValue(new Error('onnx cpu crash'))
          }))
        }
        const decoder = new ParakeetOfflineDecoder(fixtureDir, { sherpaModule: mockModule })
        await expect(
          decoder.transcribe(new Float32Array(AUDIO_SAMPLE_RATE).fill(0.3))
        ).resolves.toBe('')
        decoder.dispose()
      } finally {
        spy.mockRestore()
      }
    })

    it('guards invalid sampleRate in splitAudioAtSilenceValleys and formats inferenceDiagnostics metrics', () => {
      const pcm = new Float32Array(100).fill(0.2)
      expect(splitAudioAtSilenceValleys(pcm, 0)).toEqual([pcm])
      expect(splitAudioAtSilenceValleys(pcm, Number.NaN)).toEqual([pcm])

      const model = 'Parakeet TDT · diag-test'
      recordInference(model, 'cpu', true, performance.now() - 10)
      updateInferenceMetrics(model, { threads: 4, lastRtf: 0.21 })
      // Ignore non-finite threads/lastRtf updates
      acceptInferenceObservation({
        type: 'inference-metrics-update',
        model,
        threads: Number.NaN,
        lastRtf: Number.POSITIVE_INFINITY
      })
      // Preserve threads/lastRtf across subsequent observation (e.g. fallback report)
      recordInference(model, 'cpu', true, performance.now() - 5, 'directml fallback')
      const check = inferenceChecks().find((c) => c.label === model)
      expect(check).toBeDefined()
      expect(check?.level).toBe('warn')
      expect(check?.detail).toContain('4 threads')
      expect(check?.detail).toContain('RTF 0.21×')
      expect(check?.detail).toContain('directml fallback')
    })

    it('right-sizes dualPassParakeetThreads by core count and bridges RemoteSecondPassFinalizer', async () => {
      const { dualPassParakeetThreads } =
        await import('../../../src/main/transcription/parakeetOfflineDecoder')
      const { RemoteSecondPassFinalizer } =
        await import('../../../src/main/transcription/remoteSecondPassFinalizer')

      expect(dualPassParakeetThreads(4)).toBe(1)
      expect(dualPassParakeetThreads(8)).toBe(2)
      expect(dualPassParakeetThreads(16)).toBe(4)

      let onMsg: ((ev: unknown) => void) | undefined
      let onClose: (() => void) | undefined
      const posted: unknown[] = []
      const port = {
        postMessage: jest.fn(
          (msg: { type: string; id?: string; initId?: string }, transfer?: unknown[]) => {
            if (Array.isArray(transfer) && transfer.some((t) => t instanceof ArrayBuffer)) {
              throw new TypeError('MessagePortMain transfer cannot contain ArrayBuffer')
            }
            posted.push(msg)
            if (msg.type === 'init') {
              const initId = msg.initId
              queueMicrotask(() => onMsg?.({ type: 'ready', initId, available: true }))
            } else if (msg.type === 'transcribe' && msg.id) {
              const id = msg.id
              queueMicrotask(() => onMsg?.({ type: 'result', id, text: 'Remote result' }))
            }
          }
        ),
        on: (ev: string, fn: (e: unknown) => void) => {
          if (ev === 'message') onMsg = fn
          if (ev === 'close') onClose = fn as () => void
        },
        start: jest.fn(),
        close: jest.fn()
      }

      const remote = new RemoteSecondPassFinalizer(port)
      await expect(remote.init('/parakeet-dir', 2)).resolves.toBe(true)
      expect(remote.isAvailable()).toBe(true)
      await expect(
        remote.transcribe(new Float32Array(1600).fill(0.1), AUDIO_SAMPLE_RATE)
      ).resolves.toBe('Remote result')

      const abortController = new AbortController()
      abortController.abort()
      await expect(
        remote.transcribe(
          new Float32Array(1600).fill(0.1),
          AUDIO_SAMPLE_RATE,
          abortController.signal
        )
      ).resolves.toBe('')

      // resetDecoder stops the remote decoder without closing the transferred port
      remote.resetDecoder()
      expect(remote.isAvailable()).toBe(false)
      expect(port.close).not.toHaveBeenCalled()

      // Port close degrades gracefully
      await expect(remote.init('/parakeet-dir', 2)).resolves.toBe(true)
      onClose?.()
      expect(remote.isAvailable()).toBe(false)

      remote.dispose()
      expect(remote.isAvailable()).toBe(false)
      expect(port.close).toHaveBeenCalled()

      // init() resolves false after 30s timeout when ready never arrives
      jest.useFakeTimers()
      try {
        const hungPort = { postMessage: jest.fn(), on: jest.fn(), start: jest.fn() }
        const hungRemote = new RemoteSecondPassFinalizer(hungPort)
        const initPromise = hungRemote.init('/parakeet-dir', 2)
        await jest.advanceTimersByTimeAsync(30_000)
        await expect(initPromise).resolves.toBe(false)
      } finally {
        jest.useRealTimers()
      }
    })

    it('handles secondPassUtility port wiring, validation, abort, and stop cleanly', async () => {
      jest.resetModules()
      const listeners: Record<string, Array<(e: unknown) => void>> = { message: [] }
      const parentReplies: unknown[] = []
      jest.doMock('node:worker_threads', () => ({
        parentPort: {
          postMessage: (msg: unknown) => parentReplies.push(msg),
          on: (ev: string, fn: (e: unknown) => void) => {
            listeners[ev]?.push(fn)
          }
        }
      }))

      await import('../../../src/main/transcription/secondPassUtility')

      const portMessages: unknown[] = []
      const portListeners: Record<string, Array<(e: unknown) => void>> = { message: [], close: [] }
      const transferredPort = {
        postMessage: (msg: unknown) => portMessages.push(msg),
        on: (ev: string, fn: (e: unknown) => void) => {
          portListeners[ev]?.push(fn)
        },
        start: jest.fn(),
        close: jest.fn()
      }

      for (const cb of listeners.message) {
        cb({ data: { type: 'second-pass-port' }, ports: [transferredPort] })
      }
      expect(transferredPort.start).toHaveBeenCalled()

      // Invalid/missing modelDir returns available: false
      for (const cb of portListeners.message) {
        cb({ type: 'init', modelDir: '', numThreads: 2 })
      }
      await new Promise((r) => setTimeout(r, 10))
      expect(portMessages).toContainEqual({ type: 'ready', available: false })

      // Malformed transcribe payload returns empty result without crashing
      for (const cb of portListeners.message) {
        cb({ type: 'transcribe', id: 'bad-1', sampleRate: -1, samples: 'not-a-buffer' })
      }
      await new Promise((r) => setTimeout(r, 10))
      expect(portMessages).toContainEqual({ type: 'result', id: 'bad-1', text: '' })

      // Pre-aborted valid ArrayBuffer transcribe returns empty result cleanly
      for (const cb of portListeners.message) {
        cb({ type: 'abort', id: 'aborted-1' })
        cb({
          type: 'transcribe',
          id: 'aborted-1',
          sampleRate: AUDIO_SAMPLE_RATE,
          samples: new Float32Array(1600).buffer
        })
      }
      await new Promise((r) => setTimeout(r, 10))
      expect(portMessages).toContainEqual({ type: 'result', id: 'aborted-1', text: '' })

      for (const cb of portListeners.message) {
        cb({ type: 'stop' })
      }
      await new Promise((r) => setTimeout(r, 10))
      expect(portMessages).toContainEqual({ type: 'stopped' })

      // Port close disposes cleanly and reverts activePort
      for (const cb of portListeners.close) cb()
      jest.dontMock('node:worker_threads')
    })
  })
})
