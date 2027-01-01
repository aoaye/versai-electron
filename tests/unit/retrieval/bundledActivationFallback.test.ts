import { DEFAULT_SEMANTIC_MODEL_ID } from '../../../src/renderer/src/stores/scriptureStore'
import {
  activateRetrievalModel,
  autoActivateBundledRetrievalModel,
  getRetrievalModelStatus
} from '../../../src/main/modelManagerDriver'
import { ensureBundledArtifactInstalled } from '../../../src/main/retrieval/bundledArtifacts'
import { ensureIndexForModel } from '../../../src/main/retrieval/indexBuildDriver'

const mockManager = {
  list: jest.fn(),
  install: jest.fn(),
  loadEngineForIndexing: jest.fn(),
  setIndexReady: jest.fn(),
  activate: jest.fn()
}

const mockSend = jest.fn()

const mockIndexService = {
  getActive: jest.fn(),
  getActiveRecord: jest.fn(() => null),
  loadActiveFromDisk: jest.fn()
}

jest.mock('electron', () => ({
  app: {
    getAppPath: () => '/mock/app',
    getPath: () => '/mock/userData'
  },
  BrowserWindow: {
    getAllWindows: () => [{ webContents: { send: mockSend } }]
  }
}))

jest.mock('../../../src/main/store', () => ({
  getAppSettings: () => ({ desiredEmbeddingTier: 'fast' }),
  updateAppSettings: jest.fn()
}))

jest.mock('../../../src/main/retrieval/modelManager', () => ({
  ModelManager: {
    create: jest.fn(async () => mockManager)
  }
}))

jest.mock('../../../src/main/retrieval/indexActivation', () => ({
  defaultArtifactsDir: () => '/mock/artifacts',
  IndexService: jest.fn(() => mockIndexService)
}))

jest.mock('../../../src/main/retrieval/bundledArtifacts', () => ({
  DEFAULT_BUNDLED_RETRIEVAL_MODEL_ID: 'balanced-arctic-embed-s',
  resolveBundledRetrievalDir: () => '/mock/bundled',
  ensureBundledArtifactInstalled: jest.fn()
}))

jest.mock('../../../src/main/retrieval/indexBuildDriver', () => ({
  ensureIndexForModel: jest.fn()
}))

describe('Bundled Semantic Model Activation Fallback (AI-18 / VRS-469)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockIndexService.getActive.mockReturnValue(null)
    mockManager.list.mockReturnValue({
      desiredTier: 'accurate',
      activeModelId: null,
      models: [
        { manifest: { id: 'balanced-arctic-embed-s' }, modelInstalled: false },
        { manifest: { id: 'accurate-embeddinggemma-300m' }, modelInstalled: false }
      ]
    })
  })

  it('sets DEFAULT_SEMANTIC_MODEL_ID to balanced-arctic-embed-s', () => {
    expect(DEFAULT_SEMANTIC_MODEL_ID).toBe('balanced-arctic-embed-s')
  })

  it('autoActivateBundledRetrievalModel falls back from accurate-embeddinggemma-300m to balanced-arctic-embed-s', async () => {
    ;(ensureBundledArtifactInstalled as jest.Mock).mockImplementation(
      async (modelId: string) => modelId === 'balanced-arctic-embed-s'
    )

    const activated = await autoActivateBundledRetrievalModel()
    expect(activated).toBe(true)
    expect(ensureBundledArtifactInstalled).toHaveBeenCalledWith(
      'accurate-embeddinggemma-300m',
      mockManager,
      '/mock/bundled'
    )
    expect(ensureBundledArtifactInstalled).toHaveBeenCalledWith(
      'balanced-arctic-embed-s',
      mockManager,
      '/mock/bundled'
    )
    expect(ensureIndexForModel).toHaveBeenCalledWith(
      expect.objectContaining({ modelId: 'balanced-arctic-embed-s' })
    )
    expect(mockManager.activate).toHaveBeenCalledWith('balanced-arctic-embed-s')
  })

  it('activateRetrievalModel falls back to bundled balanced-arctic-embed-s when optional tier has no bundled artifact', async () => {
    let arcticInstalled = false
    mockManager.list.mockImplementation(() => ({
      desiredTier: 'accurate',
      activeModelId: null,
      models: [
        { manifest: { id: 'balanced-arctic-embed-s' }, modelInstalled: arcticInstalled },
        { manifest: { id: 'accurate-embeddinggemma-300m' }, modelInstalled: false }
      ]
    }))
    ;(ensureBundledArtifactInstalled as jest.Mock).mockImplementation(async (modelId: string) => {
      if (modelId === 'balanced-arctic-embed-s') {
        arcticInstalled = true
        return true
      }
      return false
    })

    await activateRetrievalModel('accurate-embeddinggemma-300m')
    expect(ensureIndexForModel).toHaveBeenCalledWith(
      expect.objectContaining({ modelId: 'balanced-arctic-embed-s' })
    )
    expect(mockManager.activate).toHaveBeenCalledWith('balanced-arctic-embed-s')
    expect(mockManager.install).not.toHaveBeenCalled()
  })

  it('reports autoActivating while in flight and broadcasts failed when no bundled artifact is available (VRS-474)', async () => {
    let releaseInstall!: (value: boolean) => void
    ;(ensureBundledArtifactInstalled as jest.Mock).mockImplementationOnce(
      () =>
        new Promise<boolean>((resolve) => {
          releaseInstall = resolve
        })
    )

    const activationPromise = autoActivateBundledRetrievalModel()
    const during = await getRetrievalModelStatus()
    expect(during.autoActivating).toBe(true)

    releaseInstall(false)
    ;(ensureBundledArtifactInstalled as jest.Mock).mockResolvedValueOnce(false)
    const activated = await activationPromise
    expect(activated).toBe(false)

    const after = await getRetrievalModelStatus()
    expect(after.autoActivating).toBe(false)
    expect(mockSend).toHaveBeenCalledWith(
      'retrieval:model-install-progress',
      expect.objectContaining({
        modelId: 'balanced-arctic-embed-s',
        phase: 'failed',
        progress: 0
      })
    )
  })
})
