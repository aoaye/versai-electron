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

describe('SongEditor AI authoring button gating (AI-07)', () => {
  it('disables all 4 AI buttons and shows inline Settings prompt when only deterministic-parser is active', async () => {
    installMockApi({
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
    })

    render(React.createElement(SongEditor, { onSave: jest.fn(), onCancel: jest.fn() }))

    await waitFor(() => {
      expect(
        screen.getByText('Install Local AI Assistant in Settings to enable AI tools.')
      ).toBeTruthy()
    })

    expect(
      (screen.getByText('Structure lyrics').closest('button') as HTMLButtonElement).disabled
    ).toBe(true)
    expect(
      (screen.getByText('Coach projection').closest('button') as HTMLButtonElement).disabled
    ).toBe(true)
    expect(
      (screen.getByText('Check anomalies').closest('button') as HTMLButtonElement).disabled
    ).toBe(true)
    expect(
      (screen.getByText('Suggest themes').closest('button') as HTMLButtonElement).disabled
    ).toBe(true)
  })

  it('enables anomaly-classification and taxonomy-suggestion for qwen3-0.6b while gating 1.7B tasks', async () => {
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

    render(React.createElement(SongEditor, { onSave: jest.fn(), onCancel: jest.fn() }))

    await waitFor(() => {
      expect(
        (screen.getByText('Check anomalies').closest('button') as HTMLButtonElement).disabled
      ).toBe(false)
    })

    expect(
      (screen.getByText('Suggest themes').closest('button') as HTMLButtonElement).disabled
    ).toBe(false)
    expect(
      (screen.getByText('Structure lyrics').closest('button') as HTMLButtonElement).disabled
    ).toBe(true)
    expect(
      (screen.getByText('Coach projection').closest('button') as HTMLButtonElement).disabled
    ).toBe(true)
    expect(
      screen.queryByText('Install Local AI Assistant in Settings to enable AI tools.')
    ).toBeNull()
  })

  it('enables all 4 AI buttons when qwen3-1.7b is installed and active', async () => {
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

    render(React.createElement(SongEditor, { onSave: jest.fn(), onCancel: jest.fn() }))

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
