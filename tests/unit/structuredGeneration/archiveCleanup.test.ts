import { cleanUpTranscript } from '../../../src/main/structuredGeneration/archiveCleanup'
import { interruptCleanup } from '../../../src/main/structuredGeneration/cleanupJob'
import { StructuredGenerationGovernor } from '../../../src/main/structuredGeneration/governor'

let mockDeltas: string[] | undefined
const mockGovernor = new StructuredGenerationGovernor()
const mockSave = jest.fn()
const mockGenerate = jest.fn()
const mockUnload = jest.fn()
const mockStart = jest.fn()
const mockVerify = jest.fn()
let mockPhase = 'idle'
let mockListener: (s: { phase: string }) => void
let mockService = false
let mockRecording = false
jest.mock('../../../src/db/db', () => ({
  getDb: () => ({
    select: () => ({ from: () => ({ where: () => ({ get: () => ({ status: 'ENDED' }) }) }) })
  })
}))
jest.mock('../../../src/db/repositories/serviceEventRepository', () => ({
  getOpenRun: async () => (mockService ? { status: 'ACTIVE' } : null)
}))
jest.mock('../../../src/db/repositories/transcriptRepository', () => ({
  getSessionForRun: async () => ({ id: 's', status: 'CLOSED', retentionMode: 'SAVE_LOCAL' }),
  listSegments: async () =>
    mockDeltas?.map((text, index) => ({ id: String(index), text })) ?? [
      { id: 'old', text: 'outdated' },
      { id: 'a', text: 'hello everyone', supersedesSegmentId: 'old' },
      { id: 'b', text: 'read John 3:16' }
    ],
  saveTranscriptCleanup: (...args: unknown[]) => mockSave(...args)
}))
jest.mock('../../../src/main/transcription/transcriptionHost', () => ({
  getTranscriptionHost: () => ({
    getStatus: () => ({ phase: mockPhase }),
    onStatus: (listener: typeof mockListener) => {
      mockListener = listener
      return () => {}
    }
  })
}))
jest.mock('../../../src/main/transcription/serviceRecordingTranscriber', () => ({
  isRecordingTranscriptionActive: () => mockRecording
}))
jest.mock('../../../src/main/structuredGeneration/driver', () => ({
  getStructuredGenerationEngine: async () => ({ getGovernor: () => mockGovernor }),
  getStructuredGenerationModelManager: async () => ({ verifiedCleanupPath: mockVerify }),
  createArchiveCleanupHost: () => ({
    ensureLoaded: mockStart,
    generate: mockGenerate,
    unload: mockUnload
  })
}))
beforeEach(() => {
  mockDeltas = undefined
  jest.resetAllMocks()
  mockVerify.mockResolvedValue('fixture.gguf')
  mockPhase = 'idle'
  mockService = mockRecording = false
})
const run = (): ReturnType<typeof cleanUpTranscript> => cleanUpTranscript('run', 's', jest.fn())
it('processes current blocks only and saves a single reversible pass with rejected chunks untouched', async () => {
  mockGenerate.mockResolvedValueOnce('Hello everyone.').mockResolvedValueOnce('Read John 3:17.')
  await expect(run()).resolves.toEqual({ changed: 1, chunks: 2, rejected: 1 })
  expect(mockSave).toHaveBeenCalledWith('run', 's', [
    { id: 'a', original: 'hello everyone', cleaned: 'Hello everyone.' },
    { id: 'b', original: 'read John 3:16', cleaned: 'read John 3:16' }
  ])
  expect(mockUnload).toHaveBeenCalled()
})
it('refuses live and offline ASR and an active service before any model initialization', async () => {
  mockPhase = 'loading'
  await expect(run()).rejects.toThrow(/transcription/)
  mockPhase = 'idle'
  mockRecording = true
  await expect(run()).rejects.toThrow(/transcription/)
  mockRecording = false
  mockService = true
  await expect(run()).rejects.toThrow(/live service/)
  expect(mockVerify).not.toHaveBeenCalled()
})
it.each(['asr', 'operator', 'service'])(
  'aborts on %s and never saves a partial result',
  async (reason) => {
    mockGenerate.mockImplementationOnce(async () => {
      if (reason === 'asr') mockListener({ phase: 'loading' })
      else if (reason === 'service') mockGovernor.preemptAuthoring('start')
      else interruptCleanup('s')
      return 'Hello everyone.'
    })
    await expect(run()).rejects.toThrow(/stopped/)
    expect(mockSave).not.toHaveBeenCalled()
    expect(mockGenerate).toHaveBeenCalledTimes(1)
    expect(mockUnload).toHaveBeenCalled()
  }
)
it('blocks duplicate runs and stops on cancellation during verification', async () => {
  mockVerify.mockImplementationOnce(async () => {
    await expect(run()).rejects.toThrow(/already running/)
    interruptCleanup('s')
    return 'fixture.gguf'
  })
  await expect(run()).rejects.toThrow(/stopped/)
  expect(mockStart).not.toHaveBeenCalled()
})

it.each([
  ['read John chapter four verse twenty', ' one'],
  ['Read Psalm chapter 119 verses one through two', ' Corinthians chapter three verse four'],
  ['read John', ' three sixteen'],
  ['read 1 Jn 3:16', ' through eighteen'],
  ['read Jn', ' 3:16']
])('preserves unfinished citations across retained deltas after %s', async (first, second) => {
  mockDeltas = [first, second]
  mockGenerate.mockImplementation(async ({ prompt }) => prompt.user + '.')
  await run()
  expect(mockSave.mock.calls[0][2][0]).toEqual({ id: '0', original: first, cleaned: first })
  expect(mockGenerate).toHaveBeenCalledTimes(1)
})
