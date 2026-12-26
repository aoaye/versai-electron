/** @jest-environment jsdom */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { ModelsHubPanel } from '../../../src/renderer/src/components/settings/sections/ModelsHubPanel'

const mockToast = jest.fn()
jest.mock('../../../src/renderer/src/components/ui', () => {
  const actual = jest.requireActual('../../../src/renderer/src/components/ui')
  return {
    ...actual,
    useToast: () => ({ toast: mockToast })
  }
})

describe('VRS-465 ModelsHubPanel', () => {
  const baseAsrPacks = [
    { id: 'nemotron-en', bytes: 600 * 1024 * 1024, installed: true, progress: null },
    { id: 'parakeet-tdt-en', bytes: 640 * 1024 * 1024, installed: false, progress: null }
  ]

  const baseSlmSnapshot = {
    activeModelId: 'granite-4.0-h-1b',
    models: [
      {
        modelId: 'granite-4.0-h-1b',
        runtime: 'llama-cpp-gguf',
        installed: true,
        isActive: true,
        phase: 'active'
      },
      {
        modelId: 'spokenly-cleanup-1',
        runtime: 'llama-cpp-gguf',
        installed: false,
        isActive: false,
        phase: 'idle'
      }
    ]
  }

  let listPacks: jest.Mock
  let listModels: jest.Mock
  let installModel: jest.Mock
  let activateModel: jest.Mock
  let removeModel: jest.Mock
  let removePack: jest.Mock

  beforeEach(() => {
    jest.clearAllMocks()
    listPacks = jest.fn().mockResolvedValue({ success: true, data: baseAsrPacks })
    listModels = jest.fn().mockResolvedValue({ success: true, data: baseSlmSnapshot })
    installModel = jest.fn().mockResolvedValue({ success: true, data: baseSlmSnapshot })
    activateModel = jest.fn().mockResolvedValue({ success: true, data: baseSlmSnapshot })
    removeModel = jest.fn().mockResolvedValue({
      success: true,
      data: {
        activeModelId: 'deterministic-parser',
        models: baseSlmSnapshot.models.map((m) =>
          m.modelId === 'granite-4.0-h-1b' ? { ...m, installed: false, isActive: false } : m
        )
      }
    })
    removePack = jest.fn().mockResolvedValue({
      success: true,
      data: baseAsrPacks.map((p) => (p.id === 'nemotron-en' ? { ...p, installed: false } : p))
    })

    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        transcription: {
          listPacks,
          installPack: jest.fn(),
          removePack
        },
        structuredGeneration: {
          listModels,
          installModel,
          activateModel,
          removeModel,
          onInstallProgress: jest.fn(() => () => {})
        }
      }
    })
  })

  it('shows total installed storage, exposes data-settings-row, and disables without deleting', async () => {
    render(<ModelsHubPanel />)

    await waitFor(() => {
      expect(screen.getByTestId('ai-models-total-storage').textContent).toMatch(/1\.43 GB used/)
    })

    const hub = screen.getByTestId('settings-ai-models-hub')
    expect(hub.getAttribute('data-settings-row')).toBe('local-ai-assistant')

    fireEvent.click(screen.getByRole('button', { name: 'Disable granite-4.0-h-1b' }))
    await waitFor(() => {
      expect(activateModel).toHaveBeenCalledWith('deterministic-parser')
    })
    expect(removeModel).not.toHaveBeenCalled()
  })

  it('requires confirmation modal before removing a model', async () => {
    render(<ModelsHubPanel />)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Remove granite-4.0-h-1b' })).toBeTruthy()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Remove granite-4.0-h-1b' }))
    expect(removeModel).not.toHaveBeenCalled()

    const confirmBtn = await screen.findByTestId('confirm-remove-model-btn')
    fireEvent.click(confirmBtn)
    await waitFor(() => {
      expect(removeModel).toHaveBeenCalledWith('granite-4.0-h-1b')
    })
  })

  it('reports warning toast when auto-activation fails after downloading Granite', async () => {
    listModels.mockResolvedValue({
      success: true,
      data: {
        activeModelId: 'deterministic-parser',
        models: [
          {
            modelId: 'granite-4.0-h-1b',
            runtime: 'llama-cpp-gguf',
            installed: false,
            isActive: false,
            phase: 'idle'
          }
        ]
      }
    })
    activateModel.mockResolvedValue({
      success: false,
      error: { message: 'Activation failed' }
    })

    render(<ModelsHubPanel />)

    const graniteRow = await screen.findByTestId('ai-model-row-granite-4.0-h-1b')
    const downloadBtn = within(graniteRow).getByRole('button', { name: /Download/i })
    fireEvent.click(downloadBtn)

    await waitFor(() => {
      expect(installModel).toHaveBeenCalledWith('granite-4.0-h-1b')
      expect(activateModel).toHaveBeenCalledWith('granite-4.0-h-1b')
      expect(mockToast).toHaveBeenCalledWith('Activation failed', 'warning')
    })
  })

  it('removes an installed ASR pack after confirmation and shows toast on IPC rejection', async () => {
    removePack.mockRejectedValueOnce(new Error('Disk busy'))
    render(<ModelsHubPanel />)

    const removeAsrBtn = await screen.findByRole('button', { name: 'Remove nemotron-en' })
    fireEvent.click(removeAsrBtn)
    expect(removePack).not.toHaveBeenCalled()

    const confirmBtn = await screen.findByTestId('confirm-remove-model-btn')
    fireEvent.click(confirmBtn)
    await waitFor(() => {
      expect(removePack).toHaveBeenCalledWith('nemotron-en')
      expect(mockToast).toHaveBeenCalledWith('Disk busy', 'warning')
    })
  })

  it('shows optional Scripture Search model, confirms removal, and reports fallback toast', async () => {
    const retrievalListModels = jest.fn().mockResolvedValue({
      success: true,
      data: {
        desiredTier: 'accurate',
        activeModelId: 'accurate-embeddinggemma-300m',
        models: [
          {
            manifest: {
              id: 'accurate-embeddinggemma-300m',
              tier: 'accurate',
              displayName: 'Accurate'
            },
            phase: 'active',
            modelInstalled: true,
            artifactsInstalled: [],
            indexReady: true,
            isActive: true,
            isDesired: true
          }
        ]
      }
    })
    const retrievalRemoveModel = jest.fn().mockResolvedValue({
      success: true,
      data: {
        desiredTier: 'balanced',
        activeModelId: 'balanced-arctic-embed-s',
        models: [
          {
            manifest: {
              id: 'accurate-embeddinggemma-300m',
              tier: 'accurate',
              displayName: 'Accurate'
            },
            phase: 'not_installed',
            modelInstalled: false,
            artifactsInstalled: [],
            indexReady: false,
            isActive: false,
            isDesired: false
          }
        ]
      }
    })
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        transcription: { listPacks, installPack: jest.fn(), removePack },
        structuredGeneration: {
          listModels,
          installModel,
          activateModel,
          removeModel,
          onInstallProgress: jest.fn(() => () => {})
        },
        retrieval: {
          listModels: retrievalListModels,
          installModel: jest.fn(),
          activateModel: jest.fn(),
          removeModel: retrievalRemoveModel
        }
      }
    })

    render(<ModelsHubPanel />)

    const removeBtn = await screen.findByRole('button', {
      name: 'Remove accurate-embeddinggemma-300m'
    })
    fireEvent.click(removeBtn)
    expect(retrievalRemoveModel).not.toHaveBeenCalled()

    const confirmBtn = await screen.findByTestId('confirm-remove-model-btn')
    fireEvent.click(confirmBtn)
    await waitFor(() => {
      expect(retrievalRemoveModel).toHaveBeenCalledWith('accurate-embeddinggemma-300m')
      expect(mockToast).toHaveBeenCalledWith(
        'Removed accurate-embeddinggemma-300m — fell back to built-in Arctic Embed S',
        'success'
      )
    })
  })
})
