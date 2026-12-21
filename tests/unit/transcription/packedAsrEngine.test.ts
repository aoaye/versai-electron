import {
  PackedAsrEngine,
  extractStreamDelta
} from '../../../src/main/transcription/packedAsrEngine'
import { TranscriptStabilizer } from '../../../src/main/transcription/transcriptStabilizer'
import * as inferenceProvider from '../../../src/main/ml/inferenceProvider'
import { ASR_PACKS } from '../../../src/shared/transcription/modelPacks'
import {
  defaultTranscriptionConfig,
  type TranscriptionHypothesis
} from '../../../src/shared/transcription'

const accept = jest.fn()
const setOption = jest.fn()
const decode = jest.fn()
const inputFinished = jest.fn()
const mockCreateStream = jest.fn(() => ({
  acceptWaveform: accept,
  setOption,
  inputFinished
}))
const mockGetResult = jest.fn(() => ({ text: 'sample words' }))
const mockReady = jest.fn()
jest.mock('sherpa-onnx-node', () => {
  const recognizer = jest.fn(() => ({
    createStream: mockCreateStream,
    getResult: mockGetResult,
    decode: (...args: unknown[]) => decode(...args),
    isReady: () => mockReady()
  }))
  return { OnlineRecognizer: recognizer, OfflineRecognizer: recognizer }
})

const CHUNK_560MS_SAMPLES = 8960

describe('downloadable speech packs', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockReady.mockReturnValue(false)
    mockGetResult.mockReturnValue({ text: 'sample words' })
  })

  it('defines 560ms continuous streaming metadata for Nemotron packs and omits it for Qwen', () => {
    expect(ASR_PACKS['nemotron-en'].streaming).toEqual({
      chunkMs: 560,
      tailMs: 560,
      streamPolicy: 'continuous'
    })
    expect(ASR_PACKS['nemotron-multi'].streaming).toEqual({
      chunkMs: 560,
      tailMs: 560,
      streamPolicy: 'continuous'
    })
    expect(ASR_PACKS['qwen-mixed'].streaming).toBeUndefined()
  })

  it('pins auto language for each multilingual stream and emits timestamped partial and final', async () => {
    const config = defaultTranscriptionConfig({
      backendId: 'nemotron-multi',
      spokenLanguage: { mode: 'auto' }
    })
    const engine = new PackedAsrEngine('nemotron-multi', '/fixture')
    const events: TranscriptionHypothesis[] = []
    engine.onHypothesis((event) => events.push(event))
    await engine.start(config)
    mockReady.mockReturnValueOnce(true)
    engine.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES), {
      audioStartMs: 100,
      capturedStartMs: 1000
    })
    engine.notifySpeechEnd()
    engine.notifySpeechEnd()
    expect(setOption).toHaveBeenCalledWith('language', 'auto')
    expect(events.map((e) => e.kind)).toEqual(['partial', 'final'])
    expect(events[1]).toMatchObject({
      utteranceId: events[0].utteranceId,
      revision: 2,
      windowStartMs: 100,
      windowEndMs: 660,
      capturedEndMs: 1560,
      profileId: 'nemotron-multi'
    })
  })

  it('batches 20ms frames into 560ms chunks before calling acceptWaveform', async () => {
    const engine = new PackedAsrEngine('nemotron-en', '/fixture')
    await engine.start(defaultTranscriptionConfig({ backendId: 'nemotron-en' }))

    // 27 frames * 320 = 8,640 samples (< 8,960): should buffer without native calls
    for (let i = 0; i < 27; i++) {
      engine.pushAudio(new Float32Array(320))
    }
    expect(accept).not.toHaveBeenCalled()

    // 28th frame reaches exact 8,960 samples (560 ms)
    engine.pushAudio(new Float32Array(320))
    expect(accept).toHaveBeenCalledTimes(1)
    expect(accept.mock.calls[0][0].samples.length).toBe(CHUNK_560MS_SAMPLES)
  })

  it('flushes short utterances (< 560ms) with a 560ms silence tail on notifySpeechEnd', async () => {
    const engine = new PackedAsrEngine('nemotron-en', '/fixture')
    const events: TranscriptionHypothesis[] = []
    engine.onHypothesis((e) => events.push(e))
    await engine.start(defaultTranscriptionConfig({ backendId: 'nemotron-en' }))

    engine.pushAudio(new Float32Array(320), { audioStartMs: 50, capturedStartMs: 500 })
    expect(accept).not.toHaveBeenCalled()

    engine.notifySpeechEnd()
    expect(accept.mock.calls.map(([p]) => p.samples.length)).toEqual([320, CHUNK_560MS_SAMPLES])
    expect(events.map((e) => e.kind)).toEqual(['final'])
    expect(events[0]).toMatchObject({
      revision: 1,
      windowStartMs: 50,
      windowEndMs: 70,
      capturedEndMs: 520
    })
  })

  it('keeps the native stream alive across VAD pauses and strips cumulative prefix for TranscriptStabilizer', async () => {
    const engine = new PackedAsrEngine('nemotron-en', '/fixture')
    const stabilizer = new TranscriptStabilizer({ policyId: 'streaming-direct' })
    const events: TranscriptionHypothesis[] = []
    let latestCommitted = ''
    engine.onHypothesis((e) => {
      events.push(e)
      const snap = stabilizer.ingest(e)
      if (snap) latestCommitted = snap.display.committedText
    })
    await engine.start(defaultTranscriptionConfig({ backendId: 'nemotron-en' }))

    // Utterance 1
    mockGetResult.mockReturnValue({ text: 'Romans eight' })
    mockReady.mockReturnValueOnce(true)
    engine.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES), { audioStartMs: 0 })
    mockGetResult.mockReturnValue({ text: 'Romans eight twenty eight' })
    engine.notifySpeechEnd()

    expect(mockCreateStream).toHaveBeenCalledTimes(1)
    expect(inputFinished).not.toHaveBeenCalled()

    // Utterance 2 on same continuous stream (cumulative native result includes Utterance 1)
    mockGetResult.mockReturnValue({ text: 'Romans eight twenty eight for we know' })
    mockReady.mockReturnValueOnce(true)
    engine.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES), { audioStartMs: 2000 })
    mockGetResult.mockReturnValue({ text: 'Romans eight twenty eight for we know that all things' })
    engine.notifySpeechEnd()

    expect(mockCreateStream).toHaveBeenCalledTimes(1)
    expect(inputFinished).not.toHaveBeenCalled()
    expect(events.map((e) => [e.kind, e.text])).toEqual([
      ['partial', 'Romans eight'],
      ['final', 'Romans eight twenty eight'],
      ['partial', 'for we know'],
      ['final', 'for we know that all things']
    ])
    expect(events[2].utteranceId).not.toBe(events[0].utteranceId)
    expect(events[2].revision).toBe(1)
    expect(latestCommitted).toBe('Romans eight twenty eight for we know that all things')
  })

  it('rolls over continuous streams at 30s with inputFinished and resets committed prefix', async () => {
    const engine = new PackedAsrEngine('nemotron-multi', '/fixture')
    const events: TranscriptionHypothesis[] = []
    engine.onHypothesis((e) => events.push(e))
    await engine.start(
      defaultTranscriptionConfig({
        backendId: 'nemotron-multi',
        spokenLanguage: { mode: 'fixed', language: 'en-US' }
      })
    )

    // Utterance 1 commits a long prefix before rollover
    mockGetResult.mockReturnValue({ text: 'prior long committed prefix before rollover happens' })
    engine.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES), { audioStartMs: 0 })
    engine.notifySpeechEnd()

    // Remaining capacity to 30s + 560ms overflow triggers rollover and resets committedStreamText
    mockGetResult.mockReturnValue({
      text: 'prior long committed prefix before rollover happens first thirty seconds'
    })
    const toCap = 30 * 16000 - CHUNK_560MS_SAMPLES * 2
    engine.pushAudio(new Float32Array(toCap), { audioStartMs: 1000 })
    mockGetResult.mockReturnValue({ text: 'short' })
    engine.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES), { audioStartMs: 30000 })

    expect(inputFinished).toHaveBeenCalledTimes(1)
    expect(mockCreateStream).toHaveBeenCalledTimes(2)
    expect(setOption).toHaveBeenCalledTimes(2)
    expect(setOption).toHaveBeenLastCalledWith('language', 'en')

    engine.notifySpeechEnd()
    // Even though 'short' is shorter than the pre-rollover prefix, it must emit cleanly
    expect(events.at(-1)).toMatchObject({ kind: 'final', text: 'short' })
  })

  it('replays buffered chunks once without double-feeding tail on GPU-to-CPU recovery', async () => {
    const origCreateSherpaModel = inferenceProvider.createSherpaModel
    const modelSpy = jest
      .spyOn(inferenceProvider, 'createSherpaModel')
      .mockImplementation((model, create) => origCreateSherpaModel(model, create, 'dml'))
    try {
      const engine = new PackedAsrEngine('nemotron-multi', '/fixture')
      const events: TranscriptionHypothesis[] = []
      engine.onHypothesis((e) => events.push(e))
      await engine.start(
        defaultTranscriptionConfig({
          backendId: 'nemotron-multi',
          spokenLanguage: { mode: 'fixed', language: 'fr-FR' }
        })
      )

      // Chunk 1 succeeds on GPU
      mockReady.mockReturnValueOnce(true)
      mockGetResult.mockReturnValueOnce({ text: 'bonjour' })
      engine.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES), { audioStartMs: 0 })

      // On notifySpeechEnd(), GPU decode fails on the tail pass -> falls back to CPU
      accept.mockClear()
      setOption.mockClear()
      mockReady
        .mockReset()
        .mockReturnValueOnce(true)
        .mockReturnValueOnce(true)
        .mockReturnValue(false)
      decode.mockImplementationOnce(() => {
        throw new Error('directml decode failed')
      })
      mockGetResult.mockReturnValue({ text: 'bonjour monde' })
      engine.notifySpeechEnd()

      // GPU attempt feeds tail (8960) before decode throws; recovered CPU stream replays Chunk 1 (8960) + ONE tail (8960)
      expect(mockCreateStream).toHaveBeenCalledTimes(2)
      expect(setOption).toHaveBeenCalledWith('language', 'fr')
      expect(accept.mock.calls.map(([p]) => p.samples.length)).toEqual([
        CHUNK_560MS_SAMPLES,
        CHUNK_560MS_SAMPLES,
        CHUNK_560MS_SAMPLES
      ])
      expect(modelSpy).toHaveBeenCalledTimes(1)
      expect(events.at(-1)).toMatchObject({ kind: 'final', text: 'bonjour monde' })
    } finally {
      modelSpy.mockRestore()
    }
  })

  it('replays prior utterances and extracts only Utterance 2 delta on GPU->CPU fallback during Utterance 2', async () => {
    const origCreateSherpaModel = inferenceProvider.createSherpaModel
    const modelSpy = jest
      .spyOn(inferenceProvider, 'createSherpaModel')
      .mockImplementation((model, create) => origCreateSherpaModel(model, create, 'dml'))
    try {
      const engine = new PackedAsrEngine('nemotron-en', '/fixture')
      const events: TranscriptionHypothesis[] = []
      engine.onHypothesis((e) => events.push(e))
      await engine.start(defaultTranscriptionConfig({ backendId: 'nemotron-en' }))

      // Utterance 1 completes on GPU and sets committedStreamText = 'first verse'
      mockReady.mockReturnValueOnce(true).mockReturnValueOnce(true)
      mockGetResult.mockReturnValue({ text: 'first verse' })
      engine.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES), { audioStartMs: 0 })
      engine.notifySpeechEnd()
      expect(events.at(-1)).toMatchObject({ kind: 'final', text: 'first verse' })

      // Utterance 2 starts on GPU and throws during decode -> falls back to CPU
      accept.mockClear()
      mockReady
        .mockReset()
        .mockReturnValueOnce(true)
        .mockReturnValueOnce(true)
        .mockReturnValue(false)
      decode.mockImplementationOnce(() => {
        throw new Error('directml decode failed on utterance 2')
      })
      mockGetResult.mockReturnValue({ text: 'first verse second verse' })
      engine.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES), { audioStartMs: 2000 })

      // GPU attempt feeds Utterance 2 chunk (8960); recovered CPU stream replays Utterance 1 (8960) + tail (8960) + Utterance 2 (8960)
      expect(mockCreateStream).toHaveBeenCalledTimes(2)
      expect(accept.mock.calls.map(([p]) => p.samples.length)).toEqual([
        CHUNK_560MS_SAMPLES,
        CHUNK_560MS_SAMPLES,
        CHUNK_560MS_SAMPLES,
        CHUNK_560MS_SAMPLES
      ])
      expect(modelSpy).toHaveBeenCalledTimes(1)
      expect(events.at(-1)).toMatchObject({ kind: 'partial', text: 'second verse' })
    } finally {
      modelSpy.mockRestore()
    }
  })

  it('resets pending chunks and cumulative prefix on resetBuffer', async () => {
    const engine = new PackedAsrEngine('nemotron-en', '/fixture')
    const events: TranscriptionHypothesis[] = []
    engine.onHypothesis((e) => events.push(e))
    await engine.start(defaultTranscriptionConfig({ backendId: 'nemotron-en' }))

    // Commit an utterance so committedStreamText is populated, then resetBuffer()
    mockGetResult.mockReturnValue({ text: 'prior committed utterance' })
    engine.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES))
    engine.notifySpeechEnd()
    accept.mockClear()

    // New shorter text after resetBuffer() must emit cleanly (proving committedStreamText cleared)
    engine.resetBuffer()
    mockGetResult.mockReturnValue({ text: 'fresh' })
    engine.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES))
    engine.notifySpeechEnd()
    expect(events.at(-1)).toMatchObject({ kind: 'final', text: 'fresh' })

    accept.mockClear()
    events.length = 0
    engine.pushAudio(new Float32Array(320))
    engine.resetBuffer()
    engine.notifySpeechEnd()
    expect(accept).not.toHaveBeenCalled()
    expect(events).toHaveLength(0)

    await engine.stop()
    engine.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES))
    engine.notifySpeechEnd()
    expect(accept).not.toHaveBeenCalled()
  })

  it('triggers 30s rollover on notifySpeechEnd when streamSamples + tailSamples >= 30s', async () => {
    const engine = new PackedAsrEngine('nemotron-en', '/fixture')
    await engine.start(defaultTranscriptionConfig({ backendId: 'nemotron-en' }))

    // Feed 30s - 320 samples (479,680 < 480,000), then notifySpeechEnd adds 8,960 tail >= 480,000
    engine.pushAudio(new Float32Array(30 * 16000 - 320), { audioStartMs: 0 })
    expect(inputFinished).not.toHaveBeenCalled()
    engine.notifySpeechEnd()
    expect(inputFinished).toHaveBeenCalledTimes(1)
  })

  it('extractStreamDelta handles exact, Unicode, minor prefix revision, and word-boundary shifts cleanly', () => {
    expect(extractStreamDelta('hello world', '')).toBe('hello world')
    expect(extractStreamDelta('Hello world. Next line', 'Hello world.')).toBe('Next line')
    expect(extractStreamDelta('Hello world, next line', 'Hello world.')).toBe('next line')
    expect(extractStreamDelta('Hello world', 'Hello world')).toBe('')
    // Word-boundary guard: 'read' must not slice mid-word into 'ing now'
    expect(extractStreamDelta('reading', 'read')).toBe('')
    expect(extractStreamDelta('reading now', 'read')).toBe('now')
    // Leading punctuation after exact prefix is stripped cleanly
    expect(extractStreamDelta('Hello world.', 'Hello world')).toBe('')
    expect(extractStreamDelta('Hello world, next', 'Hello world')).toBe('next')
    // Spaceless CJK and mixed en+zh code-switching (including word-boundary protection)
    expect(extractStreamDelta('你好世界。明天见', '你好世界，')).toBe('明天见')
    expect(extractStreamDelta('Hello 你好明天见', 'Hello 你好')).toBe('明天见')
    expect(extractStreamDelta('Hello 你好。明天见', 'Hello 你好，')).toBe('明天见')
    expect(extractStreamDelta('Hello你好', 'Hello')).toBe('你好')
    expect(extractStreamDelta('Hello world你好', 'Hello, world')).toBe('你好')
    expect(extractStreamDelta('你好 reading', '你好 read')).toBe('')
    expect(extractStreamDelta('你好 reading now', '你好 read')).toBe('now')
    expect(extractStreamDelta("你好 he's here", '你好 he')).toBe('here')
    expect(extractStreamDelta("你好 It's good", '你好 It')).toBe('good')
    // Minor prefix revision ("It is" <-> "It's") anchors on tail without duplicating prior text
    expect(extractStreamDelta("It's good and right to praise him", 'It is good and right')).toBe(
      'to praise him'
    )
    expect(extractStreamDelta("It's good to praise him", 'It is good')).toBe('to praise him')
    expect(extractStreamDelta('Praise Him it is good and right', "Praise Him it's good")).toBe(
      'and right'
    )
    expect(extractStreamDelta("The Lord's the Shepherd", 'The Lord is the')).toBe('Shepherd')
    expect(extractStreamDelta("The Lord's Shepherd", 'The Lord the')).toBe('')
    expect(extractStreamDelta("And I'm here", 'And I and')).toBe('')
    expect(extractStreamDelta("We're in Christ in peace", 'We are in Christ in')).toBe('peace')
    expect(extractStreamDelta("And it's and right", 'And it is and')).toBe('right')
    expect(extractStreamDelta("It's good 你好明天见", 'It is good 你好')).toBe('明天见')
    expect(extractStreamDelta("It's good 你好。明天见", 'It is good 你好，')).toBe('明天见')
    expect(extractStreamDelta("It's good 你好明天见", 'It is good 你好。')).toBe('明天见')
    expect(extractStreamDelta('Chapter 28 你好明天见', 'Chapter twenty eight 你好')).toBe('明天见')
    expect(extractStreamDelta("It's good 好的。好的，明天见", 'It is good 好的')).toBe(
      '好的，明天见'
    )
    expect(extractStreamDelta("It's good 你好，请问你好吗", 'It is good 你好')).toBe('请问你好吗')
    expect(extractStreamDelta("It's good 阿门，请阿门", 'It is good 阿门')).toBe('请阿门')
    expect(extractStreamDelta("It's good コーヒー。おいしい", 'It is good コーヒー')).toBe(
      'おいしい'
    )
    // Unicode multilingual text, combining marks (\p{M}), Turkish İ, and space-before-punct (fr)
    expect(
      extractStreamDelta('Bonjour tout le monde. Merci beaucoup', 'Bonjour tout le monde,')
    ).toBe('Merci beaucoup')
    expect(extractStreamDelta('Bonjour ! Merci', 'Bonjour')).toBe('Merci')
    expect(extractStreamDelta('你好 世界 明天见', '你好 世界')).toBe('明天见')
    expect(extractStreamDelta('Привет мир, как дела', 'Привет мир.')).toBe('как дела')
    expect(extractStreamDelta('\u0915\u093e', '\u0915')).toBe('')
    expect(
      extractStreamDelta('\u4f60\u597d, \u0915\u093e \u0915\u092e', '\u4f60\u597d \u0915\u093e')
    ).toBe('\u0915\u092e')
    expect(extractStreamDelta('你好 İstanbul。明天见', '你好 İstanbul，')).toBe('明天见')
  })

  it('submits the full mixed-language utterance once and discards audio on reset', async () => {
    const engine = new PackedAsrEngine('qwen-mixed', '/fixture')
    const events: TranscriptionHypothesis[] = []
    engine.onHypothesis((event) => events.push(event))
    await engine.start(defaultTranscriptionConfig({ backendId: 'qwen-mixed' }))
    engine.pushAudio(Float32Array.of(7, 8))
    engine.resetBuffer()
    engine.pushAudio(Float32Array.of(1, 2))
    engine.pushAudio(Float32Array.of(3))
    expect(events).toHaveLength(0)
    engine.notifySpeechEnd()
    expect(decode).toHaveBeenCalledTimes(1)
    expect(accept.mock.calls[0][0].samples).toEqual(Float32Array.of(1, 2, 3))
    expect(events.map((e) => e.kind)).toEqual(['final'])
  })

  it('limits continuous mixed-language speech to 30 seconds per decode and keeps the remaining samples', async () => {
    const engine = new PackedAsrEngine('qwen-mixed', '/fixture')
    const events: TranscriptionHypothesis[] = []
    engine.onHypothesis((event) => events.push(event))
    await engine.start(defaultTranscriptionConfig({ backendId: 'qwen-mixed' }))
    engine.pushAudio(new Float32Array(30 * 16000 + 320), { audioStartMs: 120 })
    engine.notifySpeechEnd()
    expect(accept.mock.calls.map(([packet]) => packet.samples.length)).toEqual([480000, 320])
    expect(events.map((event) => [event.windowStartMs, event.windowEndMs])).toEqual([
      [120, 30120],
      [30120, 30140]
    ])
    expect(events[0].utteranceId).not.toEqual(events[1].utteranceId)
  })

  it('decodes standalone parakeet-tdt-en via ParakeetOfflineDecoder and cancels on resetBuffer', async () => {
    const transcribe = jest
      .fn()
      .mockResolvedValueOnce('Romans 8:28.')
      .mockImplementationOnce(
        (_pcm: Float32Array, _sr: number, signal?: AbortSignal) =>
          new Promise<string>((resolve) => {
            setTimeout(() => resolve(signal?.aborted ? '' : 'stale utterance'), 20)
          })
      )
    const dispose = jest.fn()
    const fakeParakeet = {
      isAvailable: () => true,
      transcribe,
      dispose
    }

    const engine = new PackedAsrEngine('parakeet-tdt-en', '/parakeet-fixture', () => fakeParakeet)
    const events: TranscriptionHypothesis[] = []
    engine.onHypothesis((e) => events.push(e))
    await engine.start(defaultTranscriptionConfig({ backendId: 'parakeet-tdt-en' }))

    engine.pushAudio(new Float32Array(16000).fill(0.2), { audioStartMs: 100 })
    engine.notifySpeechEnd()
    await engine.flushPending()
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      kind: 'final',
      text: 'Romans 8:28.',
      backendId: 'parakeet-tdt-en',
      hypothesisContract: 'cumulative-utterance',
      windowStartMs: 100,
      windowEndMs: 1100
    })

    // Start utterance 2 and cancel via resetBuffer before decode resolves
    engine.pushAudio(new Float32Array(16000).fill(0.2), { audioStartMs: 2000 })
    engine.notifySpeechEnd()
    engine.resetBuffer()
    await engine.flushPending()
    expect(events).toHaveLength(1)

    await engine.stop()
    expect(dispose).toHaveBeenCalledTimes(1)
  })

  it('upgrades nemotron-en finals with Parakeet Pass 2 and falls back to Nemotron when Pass 2 is empty', async () => {
    const transcribe = jest
      .fn()
      .mockResolvedValueOnce('In the beginning God created the heavens.')
      .mockResolvedValueOnce('')
    const dispose = jest.fn()
    const fakeParakeet = {
      isAvailable: () => true,
      transcribe,
      dispose
    }

    const engine = new PackedAsrEngine('nemotron-en', '/nemotron-fixture', () => fakeParakeet)
    const events: TranscriptionHypothesis[] = []
    engine.onHypothesis((e) => events.push(e))
    await engine.start(
      defaultTranscriptionConfig({
        backendId: 'nemotron-en',
        secondPassPackDirectory: '/parakeet-fixture'
      })
    )

    // Utterance 1: Nemotron emits partial, Parakeet upgrades final
    mockReady.mockReturnValueOnce(true).mockReturnValueOnce(true)
    mockGetResult
      .mockReturnValueOnce({ text: 'in the beginning' })
      .mockReturnValueOnce({ text: 'in the beginning god created' })
    engine.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES), { audioStartMs: 0 })
    engine.notifySpeechEnd()
    await engine.flushPending()

    expect(events.map((e) => [e.kind, e.text])).toEqual([
      ['partial', 'in the beginning'],
      ['final', 'In the beginning God created the heavens.']
    ])

    // Utterance 2: Parakeet returns empty -> cleanly falls back to Nemotron delta
    mockReady.mockReturnValueOnce(true).mockReturnValueOnce(true)
    mockGetResult
      .mockReturnValueOnce({ text: 'in the beginning god created and the earth' })
      .mockReturnValueOnce({ text: 'in the beginning god created and the earth was' })
    engine.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES), { audioStartMs: 2000 })
    engine.notifySpeechEnd()
    await engine.flushPending()

    expect(events.at(-1)).toMatchObject({ kind: 'final', text: 'and the earth was' })
    await engine.stop()
    expect(dispose).toHaveBeenCalledTimes(1)
  })

  it('rejects unavailable standalone parakeet-tdt-en and gracefully ignores unavailable secondPassPackDirectory on nemotron-en', async () => {
    const disposeA = jest.fn()
    const unavailableStandalone = new PackedAsrEngine('parakeet-tdt-en', '/bad-dir', () => ({
      isAvailable: () => false,
      transcribe: jest.fn(),
      dispose: disposeA
    }))
    await expect(
      unavailableStandalone.start(defaultTranscriptionConfig({ backendId: 'parakeet-tdt-en' }))
    ).rejects.toThrow(/incomplete/i)
    expect(disposeA).toHaveBeenCalledTimes(1)

    const disposeB = jest.fn()
    const nemotronFallback = new PackedAsrEngine('nemotron-en', '/nemotron-dir', () => ({
      isAvailable: () => false,
      transcribe: jest.fn(),
      dispose: disposeB
    }))
    const events: TranscriptionHypothesis[] = []
    nemotronFallback.onHypothesis((e) => events.push(e))
    await nemotronFallback.start(
      defaultTranscriptionConfig({
        backendId: 'nemotron-en',
        secondPassPackDirectory: '/missing-parakeet'
      })
    )
    expect(disposeB).toHaveBeenCalledTimes(1)
    mockReady.mockReturnValueOnce(true).mockReturnValueOnce(true)
    mockGetResult.mockReturnValue({ text: 'synchronous nemotron final' })
    nemotronFallback.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES), { audioStartMs: 0 })
    nemotronFallback.notifySpeechEnd()
    expect(events.at(-1)).toMatchObject({ kind: 'final', text: 'synchronous nemotron final' })
    await nemotronFallback.stop()
  })

  it('rolls over standalone parakeet-tdt-en at 12 s and preserves ordering on overlapping Nemotron->Parakeet utterances', async () => {
    const transcribeRollover = jest
      .fn()
      .mockResolvedValueOnce('first twelve seconds')
      .mockResolvedValueOnce('trailing remainder')
    const rolloverEngine = new PackedAsrEngine('parakeet-tdt-en', '/parakeet-fixture', () => ({
      isAvailable: () => true,
      transcribe: transcribeRollover,
      dispose: jest.fn()
    }))
    const rolloverEvents: TranscriptionHypothesis[] = []
    rolloverEngine.onHypothesis((e) => rolloverEvents.push(e))
    await rolloverEngine.start(defaultTranscriptionConfig({ backendId: 'parakeet-tdt-en' }))
    rolloverEngine.pushAudio(new Float32Array(12 * 16000 + 320).fill(0.2), { audioStartMs: 50 })
    rolloverEngine.notifySpeechEnd()
    await rolloverEngine.flushPending()
    expect(rolloverEvents.map((e) => e.text)).toEqual([
      'first twelve seconds',
      'trailing remainder'
    ])
    expect(rolloverEvents[0].utteranceId).not.toEqual(rolloverEvents[1].utteranceId)
    await rolloverEngine.stop()

    // Overlapping Nemotron -> Parakeet utterances: U2 starts and emits partials while U1 Pass 2 is in flight
    let releaseU1!: () => void
    const transcribeOverlap = jest
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<string>((resolve) => {
            releaseU1 = () => resolve('First verse finalized.')
          })
      )
      .mockResolvedValueOnce('Second verse finalized.')
    const dualEngine = new PackedAsrEngine('nemotron-en', '/nemotron-fixture', () => ({
      isAvailable: () => true,
      transcribe: transcribeOverlap,
      dispose: jest.fn()
    }))
    const stabilizer = new TranscriptStabilizer({ policyId: 'streaming-direct' })
    const emitted: TranscriptionHypothesis[] = []
    dualEngine.onHypothesis((e) => {
      emitted.push(e)
      stabilizer.ingest(e)
    })
    await dualEngine.start(
      defaultTranscriptionConfig({
        backendId: 'nemotron-en',
        secondPassPackDirectory: '/parakeet-fixture'
      })
    )

    // Utterance 1 ends -> Parakeet Pass 2 queued (not resolved yet)
    mockReady.mockReturnValueOnce(true).mockReturnValueOnce(true)
    mockGetResult.mockReturnValue({ text: 'first verse' })
    dualEngine.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES), { audioStartMs: 0 })
    dualEngine.notifySpeechEnd()

    // Utterance 2 starts while U1 Pass 2 is still in flight -> both U1 and U2 stay visible in provisionalTail
    mockReady.mockReturnValueOnce(true)
    mockGetResult.mockReturnValue({ text: 'first verse second verse' })
    dualEngine.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES), { audioStartMs: 1000 })
    expect(stabilizer.getSnapshot().display.provisionalTail).toBe('first verse second verse')

    // U1 Pass 2 resolves -> commits U1 while U2 stays immediately visible in provisionalTail without another chunk
    await new Promise((r) => setTimeout(r, 0))
    releaseU1()
    await new Promise((r) => setTimeout(r, 10))
    expect(stabilizer.getSnapshot().display.committedText).toBe('First verse finalized.')
    expect(stabilizer.getSnapshot().display.provisionalTail).toBe('second verse')

    // U2 ends -> U2 Pass 2 resolves after U1 in strict order
    mockReady.mockReturnValueOnce(true)
    dualEngine.notifySpeechEnd()
    await dualEngine.flushPending()
    expect(stabilizer.getSnapshot().retrieval.committedText).toBe(
      'First verse finalized. Second verse finalized.'
    )
    expect(emitted.filter((e) => e.kind === 'final').map((e) => e.text)).toEqual([
      'First verse finalized.',
      'Second verse finalized.'
    ])
    await dualEngine.stop()
  })

  it('recovers U1->U2 boundary word shifts in extractStreamDelta and bounds Pass-2 queue/timeout fallback (VRS-355)', async () => {
    expect(
      extractStreamDelta('in the book of habakkuk chapter two', 'in the book of have a cook')
    ).toBe('chapter two')
    expect(
      extractStreamDelta('in the book of habakkuk chapter two verse', 'in the book of have a cook')
    ).toBe('chapter two verse')
    expect(
      extractStreamDelta('we should say alright now let us pray', 'we should say all right')
    ).toBe('now let us pray')
    // Negative controls: contraction expansions and N->N revisions must not leak spurious words
    expect(extractStreamDelta('we know he is not', "we know he isn't")).toBe('')
    expect(extractStreamDelta("we know he isn't", 'we know he is not')).toBe('')
    expect(extractStreamDelta('the lord said i can not', 'the lord said i cannot')).toBe('')
    expect(extractStreamDelta('for god so loved the', 'for god so loved the world')).toBe('')
    expect(extractStreamDelta('for god so loved the earth', 'for god so loved the world')).toBe('')
    expect(extractStreamDelta('for god so loved this earth', 'for god so loved the world')).toBe('')
    expect(
      extractStreamDelta('for god so loved this earth he gave', 'for god so loved the world')
    ).toBe('he gave')

    let releaseU1!: () => void
    const createdOptions: Array<unknown> = []
    const transcribe = jest
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<string>((resolve) => {
            releaseU1 = () => resolve('U1 parakeet')
          })
      )
      .mockImplementationOnce(
        (_pcm, _sr, signal?: AbortSignal) =>
          new Promise<string>((resolve) => {
            signal?.addEventListener('abort', () => resolve(''), { once: true })
          })
      )
    const engine = new PackedAsrEngine(
      'nemotron-en',
      '/nemotron-fixture',
      (_dir, options) => {
        createdOptions.push(options)
        return {
          isAvailable: () => true,
          transcribe,
          dispose: jest.fn()
        }
      },
      { maxPendingSecondPassJobs: 2, secondPassTimeoutMs: 25 }
    )
    const stabilizer = new TranscriptStabilizer({ policyId: 'streaming-direct' })
    engine.onHypothesis((e) => {
      stabilizer.ingest(e)
    })
    await engine.start(
      defaultTranscriptionConfig({
        backendId: 'nemotron-en',
        secondPassPackDirectory: '/parakeet-fixture'
      })
    )
    expect(createdOptions[0]).toEqual(expect.objectContaining({ numThreads: expect.any(Number) }))

    // U1 queues (pending = 1): each decodeOnline call checks isReady() until false
    mockReady
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(false)
    mockGetResult.mockReturnValue({ text: 'u1 nemotron' })
    engine.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES), { audioStartMs: 0 })
    engine.notifySpeechEnd()

    // U2 queues (pending = 2 -> will time out after 25 ms and fall back to u2 nemotron)
    mockGetResult.mockReturnValue({ text: 'u1 nemotron u2 nemotron' })
    engine.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES), { audioStartMs: 1000 })
    engine.notifySpeechEnd()

    // U3 exceeds maxPendingSecondPassJobs=2 -> emits Pass-1 fallback immediately, ordered after U1 & U2
    mockGetResult.mockReturnValue({ text: 'u1 nemotron u2 nemotron u3 nemotron' })
    engine.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES), { audioStartMs: 2000 })
    engine.notifySpeechEnd()

    // Before U1 resolves, U3 must NOT leapfrog U1
    expect(stabilizer.getSnapshot().retrieval.committedText).toBe('')

    await new Promise((r) => setTimeout(r, 0))
    releaseU1()
    await engine.flushPending()
    expect(stabilizer.getSnapshot().retrieval.committedText).toBe(
      'U1 parakeet u2 nemotron u3 nemotron'
    )
    await engine.stop()
  })

  it('retires empty Pass-1 partials cleanly and isolates Pass-2 counters across resetBuffer (VRS-355)', async () => {
    let releaseOld!: () => void
    const transcribe = jest
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<string>((resolve) => {
            releaseOld = () => resolve('stale from prior session')
          })
      )
      .mockResolvedValueOnce('fresh session parakeet')
    const engine = new PackedAsrEngine(
      'nemotron-en',
      '/nemotron-fixture',
      () => ({
        isAvailable: () => true,
        transcribe,
        dispose: jest.fn()
      }),
      { maxPendingSecondPassJobs: 1, secondPassTimeoutMs: 0 }
    )
    const stabilizer = new TranscriptStabilizer({ policyId: 'streaming-direct' })
    engine.onHypothesis((e) => stabilizer.ingest(e))
    await engine.start(
      defaultTranscriptionConfig({
        backendId: 'nemotron-en',
        secondPassPackDirectory: '/parakeet-fixture'
      })
    )

    // Session 1: U1 queued then resetBuffer() called while in flight
    mockReady
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(false)
    mockGetResult.mockReturnValue({ text: 'old partial' })
    engine.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES), { audioStartMs: 0 })
    engine.notifySpeechEnd()
    await new Promise((r) => setTimeout(r, 0))
    engine.resetBuffer()
    stabilizer.reset()

    // Session 2: U1 queues, then old job resolves -> must NOT corrupt Session 2's counter or text
    mockReady
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(false)
    mockGetResult.mockReturnValue({ text: 'new partial' })
    engine.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES), { audioStartMs: 1000 })
    engine.notifySpeechEnd()
    releaseOld()
    await engine.flushPending()
    expect(stabilizer.getSnapshot().display.committedText).toBe('Fresh session parakeet')

    // Pause-boundary soft rollover (>= 22s) resets stream at utterance boundary
    const callsBefore = mockCreateStream.mock.calls.length
    for (let i = 0; i < 40; i++) {
      mockReady.mockReturnValueOnce(true).mockReturnValueOnce(false)
      mockGetResult.mockReturnValue({ text: 'continuous speech' })
      engine.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES), { audioStartMs: i * 560 })
    }
    mockReady.mockReturnValueOnce(true).mockReturnValueOnce(false)
    engine.notifySpeechEnd()
    mockReady.mockReturnValueOnce(true).mockReturnValueOnce(false)
    engine.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES), { audioStartMs: 25_000 })
    expect(mockCreateStream.mock.calls.length).toBeGreaterThan(callsBefore)

    await engine.stop()

    // Short (<560ms) U1 followed by U2 while U1 Pass-2 is in-flight preserves U1 -> U2 order
    let releaseShortU1!: () => void
    const shortEngine = new PackedAsrEngine('nemotron-en', '/nemotron-fixture', () => ({
      isAvailable: () => true,
      transcribe: jest
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise<string>((resolve) => {
              releaseShortU1 = () => resolve('Amen.')
            })
        )
        .mockResolvedValueOnce('Second sentence.'),
      dispose: jest.fn()
    }))
    const shortStabilizer = new TranscriptStabilizer({ policyId: 'streaming-direct' })
    shortEngine.onHypothesis((e) => shortStabilizer.ingest(e))
    await shortEngine.start(
      defaultTranscriptionConfig({
        backendId: 'nemotron-en',
        secondPassPackDirectory: '/parakeet-fixture'
      })
    )
    mockReady
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(false)
    mockGetResult.mockReturnValueOnce({ text: 'amen' }).mockReturnValueOnce({ text: 'amen second' })
    // Short (<560ms) U1: no chunk partial before notifySpeechEnd
    shortEngine.pushAudio(new Float32Array(1600), { audioStartMs: 0 })
    shortEngine.notifySpeechEnd()
    // U2 emits partial while U1 Pass-2 is still pending
    shortEngine.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES), { audioStartMs: 500 })
    shortEngine.notifySpeechEnd()
    await new Promise((r) => setTimeout(r, 0))
    releaseShortU1()
    await shortEngine.flushPending()
    expect(shortStabilizer.getSnapshot().display.committedText).toBe('Amen. Second sentence.')
    await shortEngine.stop()

    // Empty-Pass-1 U1 (Nemotron returns '') followed by U2 partial still commits U1 -> U2 in windowStartMs order
    let releaseQuietU1!: () => void
    const quietEngine = new PackedAsrEngine('nemotron-en', '/nemotron-fixture', () => ({
      isAvailable: () => true,
      transcribe: jest
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise<string>((resolve) => {
              releaseQuietU1 = () => resolve('Quiet amen.')
            })
        )
        .mockResolvedValueOnce('Next verse.'),
      dispose: jest.fn()
    }))
    const quietStabilizer = new TranscriptStabilizer({ policyId: 'streaming-direct' })
    quietEngine.onHypothesis((e) => quietStabilizer.ingest(e))
    await quietEngine.start(
      defaultTranscriptionConfig({
        backendId: 'nemotron-en',
        secondPassPackDirectory: '/parakeet-fixture'
      })
    )
    mockReady
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(false)
    mockGetResult.mockReturnValueOnce({ text: '' }).mockReturnValueOnce({ text: 'next' })
    quietEngine.pushAudio(new Float32Array(4800), { audioStartMs: 0 })
    quietEngine.notifySpeechEnd()
    quietEngine.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES), { audioStartMs: 500 })
    quietEngine.notifySpeechEnd()
    await new Promise((r) => setTimeout(r, 0))
    releaseQuietU1()
    await quietEngine.flushPending()
    expect(quietStabilizer.getSnapshot().display.committedText).toBe('Quiet amen. Next verse.')
    await quietEngine.stop()

    // Standalone parakeet-tdt-en does NOT drop >45s queued segments or timeout on secondPassTimeoutMs
    const standaloneTranscribe = jest
      .fn()
      .mockImplementationOnce(
        () => new Promise<string>((resolve) => setTimeout(() => resolve('Segment one.'), 15))
      )
      .mockResolvedValueOnce('Segment two.')
    const standaloneEngine = new PackedAsrEngine(
      'parakeet-tdt-en',
      '/parakeet-fixture',
      () => ({
        isAvailable: () => true,
        transcribe: standaloneTranscribe,
        dispose: jest.fn()
      }),
      { secondPassTimeoutMs: 5 }
    )
    const standaloneFinals: string[] = []
    standaloneEngine.onHypothesis((e) => {
      if (e.kind === 'final') standaloneFinals.push(e.text)
    })
    await standaloneEngine.start(defaultTranscriptionConfig({ backendId: 'parakeet-tdt-en' }))
    standaloneEngine.pushAudio(new Float32Array(10 * 16000).fill(0.1), { audioStartMs: 0 })
    standaloneEngine.notifySpeechEnd()
    standaloneEngine.pushAudio(new Float32Array(10 * 16000).fill(0.1), { audioStartMs: 11000 })
    standaloneEngine.notifySpeechEnd()
    await standaloneEngine.flushPending()
    expect(standaloneFinals).toEqual(['Segment one.', 'Segment two.'])
    await standaloneEngine.stop()
  })

  it('flushes parakeet-tdt-en on 350 ms clause pauses, ignores 120 ms dips, and rolls over at [8 s, 12 s] valley (VRS-356)', async () => {
    // 1. Clause pause flush after 3 s active speech + 350 ms pause (no notifySpeechEnd needed)
    const clauseTranscribe = jest
      .fn()
      .mockResolvedValueOnce('First clause from John 3:16.')
      .mockResolvedValueOnce('Second clause from Romans 8:28.')
    const clauseEngine = new PackedAsrEngine('parakeet-tdt-en', '/parakeet-fixture', () => ({
      isAvailable: () => true,
      transcribe: clauseTranscribe,
      dispose: jest.fn()
    }))
    const clauseFinals: TranscriptionHypothesis[] = []
    clauseEngine.onHypothesis((e) => {
      if (e.kind === 'final') clauseFinals.push(e)
    })
    await clauseEngine.start(defaultTranscriptionConfig({ backendId: 'parakeet-tdt-en' }))

    // 3 s speech with a brief 120 ms consonant/breath dip at 1.5 s (must NOT flush early)
    const seg1SpeechA = new Float32Array(Math.round(1.5 * 16000)).fill(0.2)
    const briefDip = new Float32Array(Math.round(0.12 * 16000)).fill(0)
    const seg1SpeechB = new Float32Array(Math.round(1.5 * 16000)).fill(0.2)
    const clausePause = new Float32Array(Math.round(0.35 * 16000)).fill(0.0005)
    clauseEngine.pushAudio(seg1SpeechA, { audioStartMs: 0 })
    clauseEngine.pushAudio(briefDip, { audioStartMs: 1500 })
    clauseEngine.pushAudio(seg1SpeechB, { audioStartMs: 1620 })
    await clauseEngine.flushPending()
    expect(clauseFinals).toHaveLength(0)

    clauseEngine.pushAudio(clausePause, { audioStartMs: 3120 })
    await clauseEngine.flushPending()
    expect(clauseFinals.map((e) => e.text)).toEqual(['First clause from John 3:16.'])

    // Trailing pure-silence notifySpeechEnd right after micro-pause flush must NOT emit extra decode
    clauseEngine.notifySpeechEnd()
    await clauseEngine.flushPending()
    expect(clauseTranscribe).toHaveBeenCalledTimes(1)

    // Quiet speaker (peak 0.03) + 350 ms pause also flushes cleanly
    clauseEngine.pushAudio(new Float32Array(2 * 16000).fill(0.03), { audioStartMs: 4000 })
    clauseEngine.pushAudio(new Float32Array(Math.round(0.35 * 16000)).fill(0.0005), {
      audioStartMs: 6000
    })
    await clauseEngine.flushPending()
    expect(clauseFinals.map((e) => e.text)).toEqual([
      'First clause from John 3:16.',
      'Second clause from Romans 8:28.'
    ])
    await clauseEngine.stop()

    // 2. Continuous 15 s speech with an 80 ms dip at 9.5 s -> [8 s, 12 s] valley rollover with exact timing
    const valleyTranscribe = jest
      .fn()
      .mockResolvedValueOnce('First continuous valley segment.')
      .mockResolvedValueOnce('Remainder valley segment.')
    const valleyEngine = new PackedAsrEngine('parakeet-tdt-en', '/parakeet-fixture', () => ({
      isAvailable: () => true,
      transcribe: valleyTranscribe,
      dispose: jest.fn()
    }))
    const valleyEvents: TranscriptionHypothesis[] = []
    valleyEngine.onHypothesis((e) => valleyEvents.push(e))
    await valleyEngine.start(defaultTranscriptionConfig({ backendId: 'parakeet-tdt-en' }))

    const continuous = new Float32Array(15 * 16000).fill(0.25)
    continuous.fill(0, Math.round(9.5 * 16000), Math.round(9.58 * 16000))
    valleyEngine.pushAudio(continuous, { audioStartMs: 100, capturedStartMs: 1000 })
    valleyEngine.notifySpeechEnd()
    await valleyEngine.flushPending()

    expect(valleyEvents.map((e) => e.text)).toEqual([
      'First continuous valley segment.',
      'Remainder valley segment.'
    ])
    expect(valleyEvents[0].windowStartMs).toBe(100)
    expect(valleyEvents[0].windowEndMs).toBeGreaterThanOrEqual(9550)
    expect(valleyEvents[0].windowEndMs).toBeLessThanOrEqual(9750)
    expect(valleyEvents[1].windowStartMs).toBe(valleyEvents[0].windowEndMs)
    expect(valleyEvents[1].windowEndMs).toBe(15100)
    expect(valleyEvents[0].capturedStartMs).toBe(1000)
    expect(valleyEvents[1].capturedStartMs).toBe(valleyEvents[0].capturedEndMs)
    expect(valleyEvents[1].capturedEndMs).toBe(16000)
    await valleyEngine.stop()
  })

  it('flushes continuous Ultra speech at 10-12s cadence and safely handles async Pass-2 warmup (VRS-360)', async () => {
    // 1. Continuous 48 s nonstop speech on Ultra without notifySpeechEnd -> 4 incremental 12 s Pass-2 segments
    const pass2Transcribe = jest
      .fn()
      .mockResolvedValueOnce('First twelve seconds from John 3:16.')
      .mockResolvedValueOnce('Second twelve seconds from Romans 8:28.')
      .mockResolvedValueOnce('Third twelve seconds from Psalm 23:1.')
      .mockResolvedValueOnce('Fourth twelve seconds from Hebrews 11:1.')
    const ultraEngine = new PackedAsrEngine('nemotron-en', '/nemotron-fixture', () => ({
      isAvailable: () => true,
      transcribe: pass2Transcribe,
      dispose: jest.fn()
    }))
    const finals: TranscriptionHypothesis[] = []
    ultraEngine.onHypothesis((e) => {
      if (e.kind === 'final') finals.push(e)
    })
    await ultraEngine.start(
      defaultTranscriptionConfig({
        backendId: 'nemotron-en',
        secondPassPackDirectory: '/parakeet-fixture'
      })
    )
    mockReady.mockReturnValue(false)
    mockGetResult.mockReturnValue({ text: 'streaming words' })
    const streamCallsBefore = mockCreateStream.mock.calls.length

    // Push 48 s of continuous loud speech in 1 s chunks without any VAD speechEnd
    // Yield microtasks each second so async Pass-2 jobs complete rather than tripping the 45 s backpressure cap
    for (let sec = 0; sec < 48; sec++) {
      ultraEngine.pushAudio(new Float32Array(16000).fill(0.2), { audioStartMs: sec * 1000 })
      await Promise.resolve()
    }
    await ultraEngine.flushPending()

    expect(pass2Transcribe).toHaveBeenCalledTimes(4)
    expect(finals.map((e) => e.text)).toEqual([
      'First twelve seconds from John 3:16.',
      'Second twelve seconds from Romans 8:28.',
      'Third twelve seconds from Psalm 23:1.',
      'Fourth twelve seconds from Hebrews 11:1.'
    ])
    expect(finals[0].windowStartMs).toBe(0)
    expect(finals[0].windowEndMs).toBe(12000)
    expect(finals[1].windowStartMs).toBe(12000)
    expect(finals[1].windowEndMs).toBe(24000)
    expect(finals[2].windowStartMs).toBe(24000)
    expect(finals[2].windowEndMs).toBe(36000)
    expect(finals[3].windowStartMs).toBe(36000)
    expect(finals[3].windowEndMs).toBe(48000)
    // Hard reset occurred at >= 22 s boundary
    expect(mockCreateStream.mock.calls.length).toBeGreaterThan(streamCallsBefore)
    await ultraEngine.stop()

    // 2. Micro-pause rollover after 10 s speech + 240 ms pause flushes before 12 s cap
    const pauseTranscribe = jest.fn().mockResolvedValueOnce('Flushed at micro pause.')
    const pauseEngine = new PackedAsrEngine('nemotron-en', '/nemotron-fixture', () => ({
      isAvailable: () => true,
      transcribe: pauseTranscribe,
      dispose: jest.fn()
    }))
    await pauseEngine.start(
      defaultTranscriptionConfig({
        backendId: 'nemotron-en',
        secondPassPackDirectory: '/parakeet-fixture'
      })
    )
    pauseEngine.pushAudio(new Float32Array(10 * 16000).fill(0.2), { audioStartMs: 0 })
    await pauseEngine.flushPending()
    expect(pauseTranscribe).not.toHaveBeenCalled()
    pauseEngine.pushAudio(new Float32Array(Math.round(0.24 * 16000)).fill(0.0005), {
      audioStartMs: 10000
    })
    await pauseEngine.flushPending()
    expect(pauseTranscribe).toHaveBeenCalledTimes(1)
    await pauseEngine.stop()

    // 3. Async Pass-2 warmup: Pass-2 starts pending, becomes ready mid-U1 -> U1 stays on Pass-1, U2 uses Pass-2
    let pass2Ready = false
    let pass2Pending = true
    const warmupTranscribe = jest.fn().mockResolvedValue('Utterance two on Parakeet.')
    const warmupDispose = jest.fn()
    const warmupEngine = new PackedAsrEngine('nemotron-en', '/nemotron-fixture', () => ({
      isAvailable: () => pass2Ready,
      isPending: () => pass2Pending,
      transcribe: warmupTranscribe,
      dispose: warmupDispose
    }))
    const warmupEvents: TranscriptionHypothesis[] = []
    warmupEngine.onHypothesis((e) => warmupEvents.push(e))
    await warmupEngine.start(
      defaultTranscriptionConfig({
        backendId: 'nemotron-en',
        secondPassPackDirectory: '/parakeet-fixture'
      })
    )
    expect(warmupDispose).not.toHaveBeenCalled()

    // U1 starts while Pass-2 is still warming up; Pass-2 becomes ready mid-U1
    mockReady.mockReturnValueOnce(true).mockReturnValueOnce(false)
    mockGetResult.mockReturnValue({ text: 'utterance one pass one' })
    warmupEngine.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES).fill(0.2), { audioStartMs: 0 })
    pass2Ready = true
    pass2Pending = false
    warmupEngine.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES).fill(0.2), { audioStartMs: 560 })
    warmupEngine.notifySpeechEnd()
    await warmupEngine.flushPending()
    expect(warmupTranscribe).not.toHaveBeenCalled()
    expect(
      warmupEvents.some((e) => e.kind === 'final' && e.text === 'utterance one pass one')
    ).toBe(true)

    // U2 starts after Pass-2 is ready -> engages Pass-2 cleanly
    warmupEngine.pushAudio(new Float32Array(CHUNK_560MS_SAMPLES).fill(0.2), { audioStartMs: 2000 })
    warmupEngine.notifySpeechEnd()
    await warmupEngine.flushPending()
    expect(warmupTranscribe).toHaveBeenCalledTimes(1)
    expect(
      warmupEvents.some((e) => e.kind === 'final' && e.text === 'Utterance two on Parakeet.')
    ).toBe(true)
    await warmupEngine.stop()
  })

  it('RemoteSecondPassFinalizer tracks isPending and ignores stale ready after resetDecoder or re-init (VRS-360)', async () => {
    const { RemoteSecondPassFinalizer } =
      await import('../../../src/main/transcription/remoteSecondPassFinalizer')
    const listeners = new Map<string, Array<(e: unknown) => void>>()
    const sent: Array<{ type: string; initId?: string }> = []
    const port = {
      postMessage: (msg: { type: string; initId?: string }) => sent.push(msg),
      on: (event: string, fn: (e: unknown) => void) => {
        const list = listeners.get(event) ?? []
        list.push(fn)
        listeners.set(event, list)
      }
    }
    const finalizer = new RemoteSecondPassFinalizer(port)
    expect(finalizer.isPending()).toBe(false)
    expect(finalizer.isAvailable()).toBe(false)

    const initPromise = finalizer.init('/parakeet-fixture', 2)
    const initId1 = sent[sent.length - 1]?.initId
    expect(initId1).toBeTruthy()
    expect(finalizer.isPending()).toBe(true)

    // Reset before ready arrives -> init resolves false and stale ready must NOT flip available
    finalizer.resetDecoder()
    expect(await initPromise).toBe(false)
    expect(finalizer.isPending()).toBe(false)
    expect(finalizer.isAvailable()).toBe(false)

    // Start init #2 while stale ready for #1 is still in flight
    const initPromise2 = finalizer.init('/parakeet-fixture', 2)
    const initId2 = sent[sent.length - 1]?.initId
    expect(initId2).toBeTruthy()
    expect(initId2).not.toBe(initId1)
    expect(finalizer.isPending()).toBe(true)

    // Stale ready from init #1 arrives after init #2 started -> must be ignored
    for (const fn of listeners.get('message') ?? []) {
      fn({ data: { type: 'ready', initId: initId1, available: true } })
    }
    expect(finalizer.isPending()).toBe(true)
    expect(finalizer.isAvailable()).toBe(false)

    // Matching ready for init #2 resolves cleanly
    for (const fn of listeners.get('message') ?? []) {
      fn({ data: { type: 'ready', initId: initId2, available: true } })
    }
    expect(await initPromise2).toBe(true)
    expect(finalizer.isPending()).toBe(false)
    expect(finalizer.isAvailable()).toBe(true)

    // Re-init immediately clears available while pending
    const initPromise3 = finalizer.init('/parakeet-fixture-2', 2)
    expect(finalizer.isAvailable()).toBe(false)
    expect(finalizer.isPending()).toBe(true)
    finalizer.dispose()
    expect(await initPromise3).toBe(false)
  })
})
