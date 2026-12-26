/** @jest-environment jsdom */
import React from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import { SongEditor } from '../../../src/renderer/src/components/workspace/SongEditor'
import type { StructuredGenerationModelSnapshot } from '../../../src/shared/structuredGeneration/ipcTypes'

jest.mock('../../../src/renderer/src/keyboard/useKeyboardScope', () => ({
  useKeyboardScope: jest.fn()
}))

function installMockApi(snapshot: StructuredGenerationModelSnapshot): void {
  ;(window as unknown as { api: unknown }).api = {
    structuredGeneration: {
      listModels: jest.fn().mockResolvedValue({ success: true, data: snapshot }),
      onInstallProgress: jest.fn().mockReturnValue(() => {}),
      run: jest.fn()
    }
  }
}

describe('SongEditor AI authoring button gating (UI-21 / AI-07 / VRS-366)', () => {
  it('hides all AI buttons and Settings prompt when only deterministic-parser is active', async () => {
    const listModels = jest.fn().mockResolvedValue({
      success: true,
      data: {
        activeModelId: 'deterministic-parser',
        models: [
          {
            modelId: 'deterministic-parser',
            runtime: 'deterministic',
            phase: 'active',
            installed: true,
            isActive: true
          },
          {
            modelId: 'granite-4.0-h-1b',
            runtime: 'llama-cpp-gguf',
            phase: 'idle',
            installed: false,
            isActive: false
          }
        ]
      }
    })
    ;(window as unknown as { api: unknown }).api = {
      structuredGeneration: {
        listModels,
        onInstallProgress: jest.fn().mockReturnValue(() => {}),
        run: jest.fn()
      }
    }

    render(React.createElement(SongEditor, { song: null, onSave: jest.fn(), onCancel: jest.fn() }))

    await waitFor(() => {
      expect(listModels).toHaveBeenCalled()
    })

    expect(
      screen.queryByText('Install Local AI Assistant in Settings to enable AI tools.')
    ).toBeNull()
    expect(screen.queryByText('Structure lyrics')).toBeNull()
    expect(screen.queryByText('Coach projection')).toBeNull()
    expect(screen.queryByText('Check anomalies')).toBeNull()
    expect(screen.queryByText('Suggest themes')).toBeNull()
    expect(screen.queryByTestId('song-editor-ai-tools')).toBeNull()
  })

  it('hides AI authoring buttons for retired qwen3-0.6b (VRS-366)', async () => {
    installMockApi({
      activeModelId: 'qwen3-0.6b',
      models: [
        {
          modelId: 'qwen3-0.6b',
          runtime: 'llama-cpp-gguf',
          phase: 'active',
          installed: true,
          isActive: true
        }
      ]
    })

    render(React.createElement(SongEditor, { song: null, onSave: jest.fn(), onCancel: jest.fn() }))

    await waitFor(() => {
      expect(screen.queryByTestId('song-editor-ai-tools')).toBeNull()
    })
    expect(screen.queryByText('Check anomalies')).toBeNull()
    expect(screen.queryByText('Suggest themes')).toBeNull()
    expect(screen.queryByText('Structure lyrics')).toBeNull()
    expect(screen.queryByText('Coach projection')).toBeNull()
  })

  it('shows and enables approved AI buttons for granite-4.0-h-1b while keeping formatting/grouping deterministic', async () => {
    installMockApi({
      activeModelId: 'granite-4.0-h-1b',
      models: [
        {
          modelId: 'granite-4.0-h-1b',
          runtime: 'llama-cpp-gguf',
          phase: 'active',
          installed: true,
          isActive: true
        }
      ]
    })

    render(React.createElement(SongEditor, { song: null, onSave: jest.fn(), onCancel: jest.fn() }))

    await waitFor(() => {
      expect(
        (screen.getByText('Check anomalies').closest('button') as HTMLButtonElement).disabled
      ).toBe(false)
    })

    expect(
      (screen.getByText('Suggest themes').closest('button') as HTMLButtonElement).disabled
    ).toBe(false)
    expect(screen.queryByText('Structure lyrics')).toBeNull()
    expect(screen.queryByText('Coach projection')).toBeNull()
  })
})
