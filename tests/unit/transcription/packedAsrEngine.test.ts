import { PackedAsrEngine } from '../../../src/main/transcription/packedAsrEngine'
import {
  defaultTranscriptionConfig,
  type TranscriptionHypothesis
} from '../../../src/shared/transcription'

const accept = jest.fn()
const setOption = jest.fn()
const decode = jest.fn()
const mockCreateStream = jest.fn(() => ({
  acceptWaveform: accept,
  setOption,
  inputFinished: jest.fn()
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

describe('downloadable speech packs', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockReady.mockReturnValue(false)
  })
  it('pins auto language for each multilingual stream and emits a single timestamped final', async () => {
    const config = defaultTranscriptionConfig({
      backendId: 'nemotron-multi',
      spokenLanguage: { mode: 'auto' }
    })
    const engine = new PackedAsrEngine('nemotron-multi', '/fixture')
    const events: TranscriptionHypothesis[] = []
    engine.onHypothesis((event) => events.push(event))
    await engine.start(config)
    mockReady.mockReturnValueOnce(true)
    engine.pushAudio(new Float32Array(320), { audioStartMs: 100, capturedStartMs: 1000 })
    engine.notifySpeechEnd()
    engine.notifySpeechEnd()
    expect(setOption).toHaveBeenCalledWith('language', 'auto')
    expect(events.map((e) => e.kind)).toEqual(['partial', 'final'])
    expect(events[1]).toMatchObject({
      utteranceId: events[0].utteranceId,
      revision: 2,
      windowStartMs: 100,
      windowEndMs: 120,
      capturedEndMs: 1020,
      profileId: 'nemotron-multi'
    })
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
})
