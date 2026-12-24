import {
  setArchiveLiveWorkloadProvider,
  resetArchiveLiveWorkloadProvider
} from '../../../src/main/serviceArchive/liveWorkload'
import { scheduleMl } from '../../../src/main/transcription/mlSerialize'
import { LiveSplitInterrupted } from '../../../src/main/speakerDiarization/sherpaSpeakerDiarizationAdapter'
import { EventEmitter } from 'node:events'
import { resolveVerifiedSpeakerPack } from '../../../src/main/speakerDiarization/speakerPack'
import * as host from '../../../src/main/ml/utilityProcessHost'
import * as runner from '../../../src/main/speakerDiarization/sherpaSpeakerDiarizationRunner'
import { runVoiceSplitWorker } from '../../../src/main/speakerDiarization/sherpaSpeakerDiarizationAdapter'
import { splitVoiceTurns } from '../../../src/main/speakerDiarization/voiceSplitWorker'
import type {
  HostToUtility,
  VoiceSplitWorkerInput
} from '../../../src/main/speakerDiarization/utilityProtocol'

const input: VoiceSplitWorkerInput = {
  recordingsDir: '/recordings',
  fileName: 'service.m4a',
  modelPaths: { embeddingModel: 'speaker.onnx', segmentationModel: 'segment.onnx' },
  turns: Array.from({ length: 4 }, (_, i) => ({
    id: String(i),
    startSeconds: i * 2,
    endSeconds: i * 2 + 1.5
  }))
}

afterEach(() => {
  resetArchiveLiveWorkloadProvider()
  jest.restoreAllMocks()
  jest.useRealTimers()
})

function setup(vectors: number[][]): {
  samples: Float32Array
  read: jest.Mock<Float32Array, [Float32Array]>
} {
  const samples = new Float32Array(8 * 16000)
  for (let i = 0; i < 4; i++) samples.fill((i + 1) / 10, i * 32000, (i + 1) * 32000)
  jest.spyOn(runner, 'loadDiarizationAudio').mockResolvedValue({ samples, sampleRate: 16000 })
  const read = jest.fn((segment: Float32Array) =>
    Float32Array.from(vectors[Math.round(segment[0]! * 10) - 1]!)
  )
  jest.spyOn(runner, 'createSpeakerEmbeddingReader').mockReturnValue(read)
  return { samples, read }
}

it('reads each mapped turn separately and returns only stable membership, independent of magnitude', async () => {
  const { read } = setup([
    [1, 0],
    [0, 2],
    [9, 0],
    [0, 1]
  ])
  await expect(splitVoiceTurns(input)).resolves.toEqual([
    ['0', '2'],
    ['1', '3']
  ])
  expect(read.mock.calls.map(([segment]) => segment.length)).toEqual([24000, 24000, 24000, 24000])
  expect(runner.createSpeakerEmbeddingReader).toHaveBeenCalledWith('speaker.onnx')
})

const a = [1, 0]
const b = [0, 1]
const mixed = [1, 1]
it.each([
  { issue: 'same voice', vectors: [a, a, a, a] },
  { issue: 'singleton', vectors: [a, a, a, b] },
  { issue: 'similar centers', vectors: [a, a, mixed, mixed] },
  { issue: 'ambiguous member', vectors: [a, a, b, mixed] },
  {
    issue: 'unrelated peers',
    vectors: [
      [1, 0, 0],
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1]
    ]
  },
  { issue: 'zero vector', vectors: [a, a, b, [0, 0]] },
  { issue: 'nonfinite vector', vectors: [a, a, b, [0, NaN]] },
  { issue: 'dimension mismatch', vectors: [a, a, b, [0, 1, 0]] }
])('refuses $issue', async ({ vectors }) => {
  setup(vectors)
  await expect(splitVoiceTurns(input)).resolves.toEqual([])
})

it('rejects short, missing, truncated and silent evidence without inferring over other audio', async () => {
  const { read, samples } = setup([])
  for (const endSeconds of [1.49, 9, NaN]) {
    await expect(
      splitVoiceTurns({
        ...input,
        turns: [{ ...input.turns[0]!, endSeconds }, ...input.turns.slice(1)]
      })
    ).resolves.toEqual([])
  }
  samples.fill(0)
  await expect(splitVoiceTurns(input)).resolves.toEqual([])
  expect(read).not.toHaveBeenCalled()
  jest.mocked(runner.loadDiarizationAudio).mockResolvedValue(null)
  await expect(splitVoiceTurns(input)).rejects.toThrow('Recording unavailable')
})

function fakeChild(): EventEmitter & {
  postMessage: jest.Mock<void, [HostToUtility]>
  kill: jest.Mock
} {
  const child = Object.assign(new EventEmitter(), {
    postMessage: jest.fn<void, [HostToUtility]>(),
    kill: jest.fn()
  })
  jest.spyOn(host, 'getElectronUtilityFork').mockReturnValue(() => child)
  return child
}

it('correlates split replies and retires the utility after one request', async () => {
  const child = fakeChild()
  const groups = [
    ['0', '1'],
    ['2', '3']
  ]
  child.postMessage.mockImplementation((message) => {
    if (message.type !== 'split') return
    child.emit('message', { type: 'split-result', requestId: 'old', groups: [] })
    child.emit('message', { data: { type: 'split-result', requestId: message.requestId, groups } })
  })
  await expect(runVoiceSplitWorker(input, new AbortController().signal)).resolves.toEqual(groups)
  expect(child.kill).toHaveBeenCalledTimes(1)
})

it('terminates active analysis and ignores late replies on cancellation', async () => {
  const child = fakeChild()
  const controller = new AbortController()
  const pending = runVoiceSplitWorker(input, controller.signal)
  await Promise.resolve()
  expect(child.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'split', input }))
  controller.abort()
  child.emit('exit', 1)
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  expect(child.kill).toHaveBeenCalledTimes(1)
})

it('yields the ML lock to ASR when service starts during analysis', async () => {
  jest.useFakeTimers()
  const child = fakeChild()
  const result = expect(
    runVoiceSplitWorker(input, new AbortController().signal)
  ).rejects.toBeInstanceOf(LiveSplitInterrupted)
  await Promise.resolve()
  expect(child.postMessage).toHaveBeenCalled()
  setArchiveLiveWorkloadProvider(() => ({
    serviceRunActive: true,
    asrBusy: true,
    presentationBusy: false
  }))
  const transcription = scheduleMl({ class: 'asr' }, async () => true)
  await jest.advanceTimersByTimeAsync(100)
  await result
  expect(child.kill).toHaveBeenCalledTimes(1)
  await expect(transcription).resolves.toBe(true)
})
it('checks Live again at dispatch before starting a queued worker', async () => {
  const child = fakeChild()
  let release!: () => void
  const running = scheduleMl(
    { class: 'asr' },
    () =>
      new Promise<void>((resolve) => {
        release = resolve
      })
  )
  await Promise.resolve()
  const pending = runVoiceSplitWorker(input, new AbortController().signal)
  setArchiveLiveWorkloadProvider(() => ({
    serviceRunActive: false,
    asrBusy: false,
    presentationBusy: true
  }))
  release()
  await running
  await expect(pending).rejects.toBeInstanceOf(LiveSplitInterrupted)
  expect(child.postMessage).not.toHaveBeenCalled()
})

it('never runs native inference in main when isolation is unavailable', async () => {
  jest.spyOn(host, 'getElectronUtilityFork').mockReturnValue(undefined)
  const { read } = setup([])
  await expect(runVoiceSplitWorker(input, new AbortController().signal)).rejects.toThrow(
    'utility unavailable'
  )
  expect(read).not.toHaveBeenCalled()
  expect(runner.loadDiarizationAudio).not.toHaveBeenCalled()
})

// Opt in with the disposable controls from scripts/diarization-benchmark/prepare-panel.py.
const fixture = process.env.VERSAI_SPEAKER_FIXTURE
if (fixture && process.env.VERSAI_SPEAKER_PANEL === '1') {
  it('separates the two selected panel voices and rejects the repeated solo control', async () => {
    const modelPaths = await resolveVerifiedSpeakerPack(fixture)
    if (!modelPaths) throw new Error('Missing fixture speaker pack')
    const run = (fileName: string, intervals: [number, number][]): Promise<string[][]> => {
      return splitVoiceTurns({
        recordingsDir: fixture,
        fileName,
        modelPaths,
        turns: intervals.map(([startSeconds, endSeconds], i) => ({
          id: String(i),
          startSeconds,
          endSeconds
        }))
      })
    }
    await expect(
      run('panel.wav', [
        [0, 6.5],
        [6.9, 12.7],
        [16.61, 20],
        [21.21, 25.3],
        [28.82, 32.2],
        [35.72, 41]
      ])
    ).resolves.toEqual([
      ['0', '3', '5'],
      ['1', '2', '4']
    ])
    await expect(
      run('solo.wav', [
        [0, 6.5],
        [6.9, 13.4],
        [13.8, 20.3],
        [20.7, 27.2]
      ])
    ).resolves.toEqual([])
  }, 30000)
}
