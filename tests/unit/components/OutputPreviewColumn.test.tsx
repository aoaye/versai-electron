/**
 * @jest-environment jsdom
 */
import { useEffect } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { OutputPreviewColumn } from '../../../src/renderer/src/components/workspace/OutputPreviewColumn'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'

const previewUnmount = jest.fn()

jest.mock('../../../src/renderer/src/components/workspace/OutputPreview', () => ({
  OutputPreview: () => {
    useEffect(() => previewUnmount, [])
    return <div data-testid="output-preview-stub" />
  }
}))

jest.mock('../../../src/renderer/src/components/suggestions/SuggestionCardStrip', () => ({
  SuggestionCardStrip: () => null
}))

jest.mock('../../../src/renderer/src/components/workspace/LiveTranscriptPanel', () => ({
  LiveTranscriptPanel: () => (
    <div data-testid="live-transcript-panel">
      <button
        type="button"
        data-testid="live-transcript-hide"
        onClick={() => {
          void useSettingsStore.getState().updateSettings({ liveTranscriptVisible: false })
        }}
      >
        Hide
      </button>
    </div>
  )
}))

describe('OutputPreviewColumn', () => {
  beforeEach(() => {
    previewUnmount.mockClear()
    useSettingsStore.setState({
      liveTranscriptVisible: true,
      updateSettings: async (patch) => {
        useSettingsStore.setState(patch)
      }
    })
  })

  it('keeps OutputPreview mounted when the transcript is hidden', () => {
    render(<OutputPreviewColumn onAcceptSuggestion={jest.fn()} />)
    expect(screen.getByTestId('output-preview-stub')).toBeInTheDocument()
    expect(screen.getByTestId('live-transcript-panel')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('live-transcript-hide'))
    expect(screen.queryByTestId('live-transcript-panel')).toBeNull()
    expect(screen.getByTestId('output-preview-stub')).toBeInTheDocument()
    expect(previewUnmount).not.toHaveBeenCalled()
  })
})
