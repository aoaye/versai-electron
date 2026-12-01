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

describe('SongEditor AI authoring button gating (UI-21 / AI-07)', () => {
  it('hides all 4 AI buttons and Settings prompt when only deterministic-parser is active', async () => {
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
            modelId: 'qwen3-1.7b',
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

  it('shows only anomaly-classification and taxonomy-suggestion for qwen3-0.6b while hiding 1.7B tasks', async () => {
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
      expect(
        (screen.getByText('Check anomalies').closest('button') as HTMLButtonElement).disabled
      ).toBe(false)
    })

    expect(
      (screen.getByText('Suggest themes').closest('button') as HTMLButtonElement).disabled
    ).toBe(false)
    expect(screen.queryByText('Structure lyrics')).toBeNull()
    expect(screen.queryByText('Coach projection')).toBeNull()
    expect(
      screen.queryByText('Install Local AI Assistant in Settings to enable AI tools.')
    ).toBeNull()
  })

  it('shows and enables all 4 AI buttons when qwen3-1.7b is installed and active', async () => {
    installMockApi({
      activeModelId: 'qwen3-1.7b',
      models: [
        {
          modelId: 'qwen3-1.7b',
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
        (screen.getByText('Structure lyrics').closest('button') as HTMLButtonElement).disabled
      ).toBe(false)
    })

    expect(
      (screen.getByText('Coach projection').closest('button') as HTMLButtonElement).disabled
    ).toBe(false)
    expect(
      (screen.getByText('Check anomalies').closest('button') as HTMLButtonElement).disabled
    ).toBe(false)
    expect(
      (screen.getByText('Suggest themes').closest('button') as HTMLButtonElement).disabled
    ).toBe(false)
  })
})
