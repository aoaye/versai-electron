import { audioSampleAdapter } from '../../../src/shared/serviceClockAdapters'
import { VoiceSplitCoordinator } from '../../../src/main/speakerDiarization/voiceSplitCoordinator'
import type { ServiceRecordingMetadata } from '../../../src/shared/serviceRecording'

const mockMappings: unknown[] = []
const mockApply = jest.fn()
const mockWorker = jest.fn()
let mockFingerprint = 'one'
let mockExact = false
let mockEnabled = true
let mockProtected = false
jest.mock('electron', () => ({ app: { getPath: () => __dirname } }))
jest.mock('../../../src/main/store', () => ({
  getAppSettings: () => ({ speakerDetectionEnabled: mockEnabled })
}))
jest.mock('../../../src/main/recording/recordingService', () => ({
  getRecordingsDir: () => __dirname
}))
jest.mock('../../../src/main/speakerDiarization/clusterCentroidStore', () => ({
  hasClusterCentroidFile: () => mockProtected
}))
jest.mock('../../../src/main/speakerDiarization/speakerPack', () => ({
  resolveVerifiedSpeakerPack: async () => ({})
}))
jest.mock('../../../src/main/speakerDiarization/sherpaSpeakerDiarizationAdapter', () => ({
  LiveSplitInterrupted: class extends Error {},
  runVoiceSplitWorker: (...args: unknown[]) => mockWorker(...args)
}))
jest.mock('../../../src/db/repositories/clockMappingRepository', () => ({
  listByRun: async () => mockMappings
}))
jest.mock('../../../src/db/repositories/diarizationRepository', () => ({
  getVoiceSplitSnapshot: () => ({
    recordingId: 'record',
    fingerprint: mockFingerprint,
    excludedCount: 2,
    turns: Array.from({ length: 6 }, (_, i) => ({
      id: String(i),
      startServiceUs: i * 2e6 + (mockExact && i === 1 ? 510000 : 0),
      endServiceUs: i * 2e6 + 2e6 + (mockExact && i === 1 ? 10000 : 0)
    }))
  }),
  applyVoiceSplitSnapshot: (...args: unknown[]) => mockApply(...args)
}))

const request = {
  requestId: 'request',
  clusterId: 'cluster',
  diarizationRunId: 'd',
  serviceRunId: 's'
}
const allowed = (): boolean => true
const recording = {
  recordingId: 'record',
  fileName: 'voiceSplitCoordinator.test.ts',
  serviceTimeOriginUs: 2e6,
  sampleCount: 160000,
  sampleRate: 16000,
  discontinuities: [],
  clockMappingSegmentIds: []
} as unknown as ServiceRecordingMetadata
const worship = jest.fn()
const coordinator = new VoiceSplitCoordinator(() => recording, worship)
beforeEach(() => {
  mockExact = false
  mockMappings.length = 0
  mockEnabled = true
  mockProtected = false
  mockFingerprint = 'one'
  mockApply.mockReset()
  mockWorker.mockReset().mockResolvedValue([
    ['1', '3'],
    ['2', '5']
  ])
  worship.mockReset().mockResolvedValue([{ startServiceUs: 9999999, endServiceUs: 10000000 }])
})
afterEach(() => {
  coordinator.invalidate()
  jest.useRealTimers()
})

it('includes a segment lasting exactly 1.5 seconds at fractional offsets', async () => {
  mockExact = true
  await coordinator.preview(request, allowed)
  expect(mockWorker.mock.calls[0][0].turns[0]).toEqual({
    id: '1',
    startSeconds: 0.51,
    endSeconds: 2.01
  })
})

it('ignores a previous open recording clock and honours the selected recording offset', async () => {
  for (const [id, origin] of [
    ['previous', 0],
    ['record', 2e6]
  ] as const) {
    mockMappings.push({
      ...audioSampleAdapter({
        serviceRunId: 's',
        sourceId: 'recording:' + id,
        sampleAnchor: 0,
        sampleRate: 16000,
        serviceUsAnchor: origin
      }),
      id,
      observationEndUs: null,
      closedAt: null,
      createdAt: new Date(0)
    })
  }
  const plan = await coordinator.preview(request, allowed)
  expect(plan.groups[0].startSeconds).toBe(0)
  expect(mockWorker.mock.calls[0][0].turns.at(-1)).toEqual({
    id: '5',
    startSeconds: 8,
    endSeconds: 10
  })
})

it('excludes any worship overlap and pre-recording speech, exposes counts and service times, consumes once', async () => {
  const preview = await coordinator.preview(request, allowed)
  expect(preview).toEqual({
    previewId: expect.any(String),
    groups: [
      { count: 2, startSeconds: 0, endSeconds: 2 },
      { count: 2, startSeconds: 2, endSeconds: 4 }
    ],
    excludedCount: 4
  })
  expect(mockWorker.mock.calls[0][0].turns).toEqual(
    [1, 2, 3, 5].map((i) => ({ id: String(i), startSeconds: i * 2 - 2, endSeconds: i * 2 }))
  )
  expect(mockApply).not.toHaveBeenCalled()
  const apply = coordinator.apply(preview.previewId, allowed)
  await expect(coordinator.apply(preview.previewId, allowed)).rejects.toThrow('expired')
  await expect(apply).resolves.toBe(true)
  expect(mockApply).toHaveBeenCalledWith(expect.objectContaining({ fingerprint: 'one' }), [
    '2',
    '5'
  ])
})
it.each(['expired', 'run', 'protected', 'disabled', 'worship', 'frame', 'cancel'])(
  'rejects changed evidence %s',
  async (reason) => {
    jest.useFakeTimers()
    const { previewId } = await coordinator.preview(request, allowed)
    if (reason === 'expired') jest.advanceTimersByTime(180001)
    if (reason === 'run') mockFingerprint = 'two'
    if (reason === 'protected') mockProtected = true
    if (reason === 'disabled') mockEnabled = false
    if (reason === 'worship') worship.mockResolvedValue([])
    if (reason === 'cancel') coordinator.cancel(request.requestId)
    await expect(coordinator.apply(previewId, () => reason !== 'frame')).rejects.toThrow()
    expect(mockApply).not.toHaveBeenCalled()
  }
)
it('refuses protected voice profiles and missing worship evidence before dispatch', async () => {
  mockProtected = true
  await expect(coordinator.preview(request, allowed)).rejects.toThrow('profiles')
  mockProtected = false
  worship.mockRejectedValue(new Error('/private/path'))
  await expect(coordinator.preview(request, allowed)).rejects.toThrow('Could not verify')
  expect(mockWorker).not.toHaveBeenCalled()
})
it('aborts only the matching preview and ignores late replies', async () => {
  mockWorker.mockImplementationOnce((_, signal: AbortSignal) => {
    expect(coordinator.cancel('other')).toBe(false)
    expect(coordinator.cancel(request.requestId)).toBe(true)
    expect(signal.aborted).toBe(true)
    return [
      ['1', '3'],
      ['2', '5']
    ]
  })
  await expect(coordinator.preview(request, allowed)).rejects.toThrow('expired')
})
it('requires a complete partition of the eligible IDs', async () => {
  for (const result of [
    [],
    [
      ['1', '3'],
      ['2', '4']
    ],
    [
      ['1', '3'],
      ['2', '3']
    ],
    [['1'], ['2', '3', '5']]
  ]) {
    mockWorker.mockResolvedValueOnce(result)
    await expect(coordinator.preview(request, allowed)).rejects.toThrow('consistent voices')
  }
})
