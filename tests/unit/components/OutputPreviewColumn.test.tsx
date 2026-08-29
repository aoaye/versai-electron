/**
 * @jest-environment jsdom
 */
import { useEffect } from 'react'
import { render, screen } from '@testing-library/react'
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

jest.mock('../../../src/renderer/src/hooks/useStabilizedTranscript', () => ({
  useStabilizedTranscript: () => ({
    display: { committedText: '', provisionalTail: '' },
    retrieval: { committedText: '' },
    revision: null,
    policyId: 'local-agreement-2'
  })
}))

jest.mock('../../../src/renderer/src/hooks/useLiveDiagnosticsFeed', () => ({
  useLiveDiagnosticsFeed: jest.fn()
}))

describe('OutputPreviewColumn', () => {
  beforeEach(() => {
    previewUnmount.mockClear()
    useSettingsStore.setState({
      liveTranscriptVisible: true,
      audioCaptureEnabled: false,
      liveSuggestionDiagnosticsEnabled: false
    })
  })

  it('does not host the live transcript or diagnostics; OutputPreview stays mounted', () => {
    useSettingsStore.setState({
      audioCaptureEnabled: true,
      liveSuggestionDiagnosticsEnabled: true
    })
    render(<OutputPreviewColumn onAcceptSuggestion={jest.fn()} />)
    expect(screen.getByTestId('output-preview-stub')).toBeInTheDocument()
    expect(screen.queryByTestId('live-transcript-panel')).not.toBeInTheDocument()
    expect(screen.queryByTestId('live-diagnostics-panel')).not.toBeInTheDocument()
    expect(previewUnmount).not.toHaveBeenCalled()
  })
})
