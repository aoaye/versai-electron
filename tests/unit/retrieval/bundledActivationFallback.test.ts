import { DEFAULT_SEMANTIC_MODEL_ID } from '../../../src/renderer/src/stores/scriptureStore'
import {
  activateRetrievalModel,
  autoActivateBundledRetrievalModel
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

const mockIndexService = {
  getActive: jest.fn(),
  loadActiveFromDisk: jest.fn()
}

jest.mock('electron', () => ({
  app: {
    getAppPath: () => '/mock/app',
    getPath: () => '/mock/userData'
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
  DEFAULT_BUNDLED_RETRIEVAL_MODEL_ID: 'balanced-bge-small-en',
  resolveBundledRetrievalDir: () => '/mock/bundled',
  ensureBundledArtifactInstalled: jest.fn()
}))

jest.mock('../../../src/main/retrieval/indexBuildDriver', () => ({
  ensureIndexForModel: jest.fn()
}))

describe('Bundled Semantic Model Activation Fallback (AI-18)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockIndexService.getActive.mockReturnValue(null)
    mockManager.list.mockReturnValue({
      desiredTier: 'fast',
      activeModelId: null,
      models: [
        { manifest: { id: 'fast-minilm-l6-v2' }, modelInstalled: false },
        { manifest: { id: 'balanced-bge-small-en' }, modelInstalled: false }
      ]
    })
  })

  it('sets DEFAULT_SEMANTIC_MODEL_ID to balanced-bge-small-en', () => {
    expect(DEFAULT_SEMANTIC_MODEL_ID).toBe('balanced-bge-small-en')
  })

  it('autoActivateBundledRetrievalModel falls back from fast-minilm-l6-v2 to balanced-bge-small-en', async () => {
    ;(ensureBundledArtifactInstalled as jest.Mock).mockImplementation(
      async (modelId: string) => modelId === 'balanced-bge-small-en'
    )

    const activated = await autoActivateBundledRetrievalModel()
    expect(activated).toBe(true)
    expect(ensureBundledArtifactInstalled).toHaveBeenCalledWith(
      'fast-minilm-l6-v2',
      mockManager,
      '/mock/bundled'
    )
    expect(ensureBundledArtifactInstalled).toHaveBeenCalledWith(
      'balanced-bge-small-en',
      mockManager,
      '/mock/bundled'
    )
    expect(ensureIndexForModel).toHaveBeenCalledWith(
      expect.objectContaining({ modelId: 'balanced-bge-small-en' })
    )
    expect(mockManager.activate).toHaveBeenCalledWith('balanced-bge-small-en')
  })

  it('activateRetrievalModel falls back to bundled balanced-bge-small-en when fast has no bundled artifact', async () => {
    let bgeInstalled = false
    mockManager.list.mockImplementation(() => ({
      desiredTier: 'fast',
      activeModelId: null,
      models: [
        { manifest: { id: 'fast-minilm-l6-v2' }, modelInstalled: false },
        { manifest: { id: 'balanced-bge-small-en' }, modelInstalled: bgeInstalled }
      ]
    }))
    ;(ensureBundledArtifactInstalled as jest.Mock).mockImplementation(async (modelId: string) => {
      if (modelId === 'balanced-bge-small-en') {
        bgeInstalled = true
        return true
      }
      return false
    })

    await activateRetrievalModel('fast-minilm-l6-v2')
    expect(ensureIndexForModel).toHaveBeenCalledWith(
      expect.objectContaining({ modelId: 'balanced-bge-small-en' })
    )
    expect(mockManager.activate).toHaveBeenCalledWith('balanced-bge-small-en')
    expect(mockManager.install).not.toHaveBeenCalled()
  })
})
