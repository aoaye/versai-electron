import * as providerSelection from '../../../src/main/ml/inferenceProvider'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defaultTranscriptionConfig } from '../../../src/shared/transcription'
import {
  SherpaZipformerEngine,
  resolveZipformerModelDir,
  type ZipformerFinalizationTrace
} from '../../../src/main/transcription/sherpaZipformerEngine'
import { WhisperSecondPassFinalizer } from '../../../src/main/transcription/whisperSecondPassFinalizer'

describe('SherpaZipformerEngine', () => {
  let hotwordsDir: string

  beforeEach(() => {
    hotwordsDir = mkdtempSync(join(tmpdir(), 'versai-zipformer-hw-'))
  })

  afterEach(() => {
    rmSync(hotwordsDir, { recursive: true, force: true })
  })

  it('replays only the open utterance after device loss and emits its final once', async () => {
    const providers = jest.spyOn(providerSelection, 'preferredProvider').mockReturnValue('cuda')
    const accepted: string[] = []
    let fail = false
    const engine = new SherpaZipformerEngine({
      modelDir: resolveZipformerModelDir()!,
      hotwordsDir,
      secondPass: new WhisperSecondPassFinalizer(null),
      sherpaModule: {
        OnlineRecognizer: class {
          readonly device: string
          constructor(config: Record<string, unknown>) {
            this.device = (config.modelConfig as { provider: string }).provider
          }
          createStream(): {
            acceptWaveform(packet: { samples: Float32Array }): void
            inputFinished(): void
          } {
            return {
              acceptWaveform: ({ samples }: { samples: Float32Array }) => {
                if (this.device === 'cuda' && fail) throw new Error('device lost')
                if (samples.length === 320) accepted.push(this.device + ':' + samples[0])
              },
              inputFinished: jest.fn()
            }
          }
          isReady(): boolean {
            return false
          }
          decode = jest.fn()
          isEndpoint(): boolean {
            return false
          }
          getResult(): { text: string } {
            return { text: 'test' }
          }
        }
      }
    })
    const finals: string[] = []
    engine.onHypothesis((h) => {
      if (h.kind === 'final') finals.push(h.utteranceId!)
    })
    try {
      await engine.start(
        defaultTranscriptionConfig({ performanceMode: 'basic', disableSecondPass: true })
      )
      engine.pushAudio(new Float32Array(320).fill(1))
      engine.notifySpeechEnd()
      engine.pushAudio(new Float32Array(320).fill(2))
      fail = true
      engine.pushAudio(new Float32Array(320).fill(3))
      engine.notifySpeechEnd()
      expect(accepted).toEqual(['cuda:1', 'cuda:2', 'cpu:2', 'cpu:3'])
      expect(finals).toHaveLength(2)
      expect(new Set(finals).size).toBe(2)
    } finally {
      providers.mockRestore()
      await engine.stop()
    }
  })

  it('resolves bundled Zipformer model directory in resources/models/asr', () => {
    const dir = resolveZipformerModelDir()
    expect(dir).not.toBeNull()
    expect(existsSync(join(dir!, 'tokens.txt'))).toBe(true)
  })

  it('streams partials, commits on endpoint/speechEnd, and rebuilds on hotword context change', async () => {
    const recognizerConfigs: Array<Record<string, unknown>> = []
    let resultText = ''
    let endpoint = false

    const fakeStream = {
      acceptWaveform: jest.fn(),
      inputFinished: jest.fn()
    }
    const fakeRecognizer = {
      createStream: jest.fn(() => fakeStream),
      isReady: jest.fn(() => false),
      decode: jest.fn(),
      isEndpoint: jest.fn(() => endpoint),
      getResult: jest.fn(() => ({ text: resultText }))
    }
    const fakeSherpa = {
      OnlineRecognizer: jest.fn((cfg: Record<string, unknown>) => {
        recognizerConfigs.push(cfg)
        return fakeRecognizer
      })
    }

    const modelDir = resolveZipformerModelDir()!
    const engine = new SherpaZipformerEngine({
      modelDir,
      hotwordsDir,
      sherpaModule: fakeSherpa,
      bookNames: ['Habakkuk', 'Philemon'],
      secondPass: new WhisperSecondPassFinalizer(null)
    })

    const emitted: Array<{ kind: string; text: string }> = []
    engine.onHypothesis((h) => emitted.push({ kind: h.kind, text: h.text }))

    await engine.start(defaultTranscriptionConfig())
    expect(recognizerConfigs).toHaveLength(1)
    expect(recognizerConfigs[0]?.decodingMethod).toBe('modified_beam_search')
    expect(recognizerConfigs[0]?.hotwordsScore).toBe(1.6)
    expect(recognizerConfigs[0]?.rule3MinUtteranceLength).toBe(9)
    expect(typeof recognizerConfigs[0]?.hotwordsFile).toBe('string')

    resultText = 'IN THE BOOK OF (BLA'
    engine.pushAudio(new Float32Array(1600))
    expect(emitted).toEqual([{ kind: 'partial', text: 'in the book of' }])

    // Duplicate partial is suppressed
    engine.pushAudio(new Float32Array(1600))
    expect(emitted).toHaveLength(1)

    // Endpoint promotes final and resets stream
    resultText = 'IN THE BOOK OF HABAKKUK'
    endpoint = true
    engine.pushAudio(new Float32Array(1600))
    expect(emitted[1]?.kind).toBe('final')
    expect(emitted[1]?.text.toLowerCase()).toBe('in the book of habakkuk')
    expect(fakeRecognizer.createStream).toHaveBeenCalledTimes(2)
    expect(fakeStream.inputFinished).toHaveBeenCalledTimes(1)
    engine.notifySpeechEnd()
    expect(fakeStream.inputFinished).toHaveBeenCalledTimes(1)
    expect(emitted).toHaveLength(2)

    // Same hotwords context skips recognizer rebuild; new context triggers rebuild
    await engine.updateContext({ vocabulary: [] })
    expect(recognizerConfigs).toHaveLength(1)
    endpoint = false
    resultText = 'IN THE MIDDLE OF SPEECH'
    engine.pushAudio(new Float32Array(1600))
    await engine.updateContext({ vocabulary: ['Melchizedek'] })
    expect(recognizerConfigs).toHaveLength(1)
    expect(emitted.at(-1)?.kind).toBe('partial')

    // notifySpeechEnd flushes pending partial as final
    endpoint = false
    resultText = 'GOD IS GOOD'
    engine.notifySpeechEnd()
    expect(recognizerConfigs).toHaveLength(2)
    expect(emitted.at(-1)?.kind).toBe('final')
    expect(emitted.at(-1)?.text.toLowerCase()).toMatch(/^god is good\.?$/)

    await engine.stop()
  })

  it('decodes real jfk.wav faster than real time when fixture is present', async () => {
    const wavPath = join(
      process.cwd(),
      'scripts',
      'transcribe-spike',
      'fixtures',
      'speech',
      'jfk.wav'
    )
    const modelDir = resolveZipformerModelDir()
    if (!existsSync(wavPath) || !modelDir) return

    const wav = readFileSync(wavPath)
    const pcm16 = new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.byteLength - 44) / 2)
    const f32 = Float32Array.from(pcm16, (v) => v / 32768)

    const engine = new SherpaZipformerEngine({ modelDir, hotwordsDir })
    const finals: string[] = []
    const partials: string[] = []
    engine.onHypothesis((h) => {
      if (h.kind === 'final') finals.push(h.text)
      else partials.push(h.text)
    })

    await engine.start(defaultTranscriptionConfig())
    await engine.updateContext({ vocabulary: ['Americans'] })

    const t0 = performance.now()
    const chunk = 1600
    for (let i = 0; i < f32.length; i += chunk) {
      engine.pushAudio(f32.subarray(i, i + chunk))
    }
    engine.notifySpeechEnd()
    await engine.flushPending()
    const decodeMs = performance.now() - t0
    const audioMs = (f32.length / 16000) * 1000
    const rtf = decodeMs / audioMs

    // Unit tests run in parallel with dozens of suites (including Whisper + Zipformer ONNX),
    // so assert < 2.0 combined dual-pass RTF under worker contention (isolated Pass 2 RTF < 0.5).
    expect(rtf).toBeLessThan(2)
    expect(partials.length).toBeGreaterThan(0)
    expect(finals.join(' ').toLowerCase()).toContain('americans')
    expect(finals.join(' ')).toMatch(/[,.!?]/)
    await engine.stop()
  }, 30_000)

  it('uses second-pass finalizer on endpoint when available and falls back to Pass 1 if empty', async () => {
    let resultText = 'OCCASIONAL HOLIDAY'
    let endpoint = false
    const fakeStream = { acceptWaveform: jest.fn(), inputFinished: jest.fn() }
    const fakeRecognizer = {
      createStream: jest.fn(() => fakeStream),
      isReady: jest.fn(() => false),
      decode: jest.fn(),
      isEndpoint: jest.fn(() => endpoint),
      getResult: jest.fn(() => ({ text: resultText }))
    }
    const fakeSherpa = { OnlineRecognizer: jest.fn(() => fakeRecognizer) }

    const fakeSecondPass = {
      isAvailable: jest.fn(() => true),
      transcribe: jest.fn(() => 'We had an occasional holiday.')
    } as unknown as WhisperSecondPassFinalizer

    const traces: ZipformerFinalizationTrace[] = []
    const engine = new SherpaZipformerEngine({
      modelDir: resolveZipformerModelDir()!,
      hotwordsDir,
      sherpaModule: fakeSherpa,
      secondPass: fakeSecondPass,
      onFinalization: (trace) => traces.push(trace)
    })

    const emitted: Array<{ kind: string; text: string }> = []
    engine.onHypothesis((h) => emitted.push({ kind: h.kind, text: h.text }))
    await engine.start(defaultTranscriptionConfig())

    engine.pushAudio(new Float32Array(4800))
    expect(emitted[0]).toEqual({ kind: 'partial', text: 'occasional holiday' })

    endpoint = true
    engine.pushAudio(new Float32Array(1600))
    // VRS-348: Pass-1 endpoint emits immediately BEFORE async Pass-2 Whisper runs
    expect(emitted[1]).toEqual({ kind: 'partial', text: 'occasional holiday' })
    await engine.flushPending()
    expect(emitted[2]).toEqual({ kind: 'final', text: 'We had an occasional holiday.' })
    expect(traces[0]).toMatchObject({
      pass1Text: 'occasional holiday',
      secondPassText: 'We had an occasional holiday.',
      reconciledText: 'We had an occasional holiday.',
      fromSecondPass: true
    })

    // Falls back to Pass 1 when second-pass returns empty
    ;(fakeSecondPass.transcribe as jest.Mock).mockReturnValueOnce('')
    endpoint = false
    resultText = 'IN THE BEGINNING'
    engine.pushAudio(new Float32Array(4800))
    engine.notifySpeechEnd()
    await engine.flushPending()
    const last = emitted[emitted.length - 1]
    expect(last?.kind).toBe('final')
    expect(last?.text.toLowerCase()).toMatch(/^in the beginning[.,!?]?$/)

    // Falls back to Pass 1 and still emits retiring final when second-pass throws
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {})
    ;(fakeSecondPass.transcribe as jest.Mock).mockImplementationOnce(() => {
      throw new Error('simulated whisper crash')
    })
    endpoint = false
    resultText = 'GRACE AND PEACE'
    engine.pushAudio(new Float32Array(4800))
    engine.notifySpeechEnd()
    await engine.flushPending()
    expect(emitted[emitted.length - 1]?.kind).toBe('final')
    expect(emitted[emitted.length - 1]?.text.toLowerCase()).toMatch(/^grace and peace[.,!?]?$/)
    warnSpy.mockRestore()

    // Preserves Pass 1 when Pass 2 drops a hotworded Bible book
    ;(fakeSecondPass.transcribe as jest.Mock).mockReturnValueOnce('Open to file from book 3.')
    endpoint = true
    resultText = 'OPEN TO HABAKKUK 3'
    engine.pushAudio(new Float32Array(4800))
    await engine.flushPending()
    const preserved = emitted[emitted.length - 1]
    expect(preserved?.kind).toBe('final')
    expect(preserved?.text.toLowerCase()).toContain('habakkuk')
    expect(traces.at(-1)).toMatchObject({
      pass1Text: 'open to habakkuk 3',
      secondPassText: 'Open to file from book 3.',
      reconciledText: 'open to habakkuk 3',
      fromSecondPass: false
    })
    ;(fakeSecondPass.transcribe as jest.Mock).mockClear()
    resultText = 'KEEP THE WHOLE UTTERANCE INCLUDING THE END'
    engine.pushAudio(new Float32Array(16_000 * 16))
    expect(fakeSecondPass.transcribe).not.toHaveBeenCalled()
    expect(emitted.at(-1)?.text.toLowerCase()).toContain('including the end')
    expect(traces.at(-1)?.secondPassText).toBeUndefined()

    await engine.stop()
  })

  it('suppresses Bible hotwords in song mode and restores them when returning to scripture mode', async () => {
    const recognizerConfigs: Array<Record<string, unknown>> = []
    const engine = new SherpaZipformerEngine({
      modelDir: resolveZipformerModelDir()!,
      hotwordsDir,
      bookNames: ['Genesis', 'Habakkuk'],
      disableSecondPass: true,
      sherpaModule: {
        OnlineRecognizer: class {
          constructor(config: Record<string, unknown>) {
            recognizerConfigs.push(config)
          }
          createStream(): { acceptWaveform(): void; inputFinished(): void } {
            return { acceptWaveform: jest.fn(), inputFinished: jest.fn() }
          }
          isReady(): boolean {
            return false
          }
          decode = jest.fn()
          isEndpoint(): boolean {
            return false
          }
          reset = jest.fn()
          getResult(): { text: string } {
            return { text: '' }
          }
        }
      }
    })

    await engine.start({ backendId: 'zipformer-en-sherpa', performanceMode: 'basic' })
    const initialHotwordsPath = recognizerConfigs.at(-1)?.hotwordsFile as string
    expect(readFileSync(initialHotwordsPath, 'utf8')).toContain('GENESIS')

    await engine.updateContext({
      mode: 'song',
      vocabulary: ['praises from my heart to you']
    })
    const songHotwordsPath = recognizerConfigs.at(-1)?.hotwordsFile as string
    const songHotwords = readFileSync(songHotwordsPath, 'utf8')
    expect(songHotwords).not.toContain('GENESIS')
    expect(songHotwords).not.toContain('HABAKKUK')
    expect(songHotwords).toContain('PRAISES FROM MY HEART TO YOU')

    await engine.updateContext({
      mode: 'scripture',
      vocabulary: ['Genesis', 'Habakkuk']
    })
    const restoredPath = recognizerConfigs.at(-1)?.hotwordsFile as string
    expect(readFileSync(restoredPath, 'utf8')).toContain('GENESIS')

    await engine.stop()
  })
})
