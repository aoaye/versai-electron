import { act } from 'react'
import { render, screen } from '@testing-library/react'
import { ToastProvider } from '../../../src/renderer/src/components/ui/Toast'
import { MediaSection } from '../../../src/renderer/src/components/settings/sections/MediaSection'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'

describe('MediaSection scripture browse controls', () => {
  it('disables the viewer column control while whole-book scrolling is on', () => {
    act(() => {
      useSettingsStore.setState({
        scriptureBrowseMode: 'continuous',
        scriptureViewerColumns: 2
      })
    })
    render(
      <ToastProvider>
        <MediaSection matchingIds={null} />
      </ToastProvider>
    )
    expect(screen.getByTestId('scripture-viewer-columns-1')).toBeDisabled()
    expect(screen.getByTestId('scripture-viewer-columns-2')).toBeDisabled()
  })

  it('enables the viewer column control in chapter mode', () => {
    act(() => {
      useSettingsStore.setState({
        scriptureBrowseMode: 'chapter',
        scriptureViewerColumns: 1
      })
    })
    render(
      <ToastProvider>
        <MediaSection matchingIds={null} />
      </ToastProvider>
    )
    expect(screen.getByTestId('scripture-viewer-columns-1')).toBeEnabled()
    expect(screen.getByTestId('scripture-viewer-columns-2')).toBeEnabled()
  })
})
