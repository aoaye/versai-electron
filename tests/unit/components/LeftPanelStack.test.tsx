/**
 * @jest-environment jsdom
 */
import type { ReactNode } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { LeftPanelStack } from '../../../src/renderer/src/components/workspace/LeftPanelStack'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import {
  DEFAULT_LEFT_PANEL_COLLAPSED,
  DEFAULT_LEFT_PANEL_ORDER
} from '../../../src/shared/leftPanelStack'

function PaneStub({
  name,
  collapsed,
  dragHandle,
  collapseControl
}: {
  name: string
  collapsed: boolean
  dragHandle: ReactNode
  collapseControl: ReactNode
}): JSX.Element {
  return (
    <div>
      {dragHandle}
      {collapseControl}
      <span>{name}</span>
      {collapsed ? null : <div data-testid={`${name}-body`}>{name} body</div>}
    </div>
  )
}

function renderStack(): void {
  render(
    <LeftPanelStack
      renderServiceFlow={(chrome) => <PaneStub name="agenda" {...chrome} />}
      renderLibraryBrowser={(chrome) => <PaneStub name="library" {...chrome} />}
      renderLiveTranscript={(chrome) => <PaneStub name="transcript" {...chrome} />}
    />
  )
}

describe('LeftPanelStack', () => {
  beforeEach(() => {
    window.api = {
      settings: { update: jest.fn().mockResolvedValue({ success: true }) }
    } as unknown as typeof window.api
    useSettingsStore.setState({
      leftPanelOrder: [...DEFAULT_LEFT_PANEL_ORDER],
      leftPanelCollapsed: { ...DEFAULT_LEFT_PANEL_COLLAPSED },
      liveTranscriptVisible: true
    })
  })

  it('renders three panes with the transcript collapsed by default', () => {
    renderStack()
    expect(screen.getByTestId('left-panel-service-flow')).toHaveAttribute('data-collapsed', 'false')
    expect(screen.getByTestId('left-panel-library-browser')).toHaveAttribute(
      'data-collapsed',
      'false'
    )
    expect(screen.getByTestId('left-panel-live-transcript')).toHaveAttribute(
      'data-collapsed',
      'true'
    )
    expect(screen.getByTestId('agenda-body')).toBeInTheDocument()
    expect(screen.getByTestId('library-body')).toBeInTheDocument()
    expect(screen.queryByTestId('transcript-body')).not.toBeInTheDocument()
  })

  it('collapses Agenda to a header and restores the body', () => {
    renderStack()
    fireEvent.click(screen.getByTestId('left-panel-collapse-service-flow'))
    expect(screen.queryByTestId('agenda-body')).not.toBeInTheDocument()
    expect(screen.getByTestId('left-panel-service-flow')).toHaveAttribute('data-collapsed', 'true')
    fireEvent.click(screen.getByTestId('left-panel-collapse-service-flow'))
    expect(screen.getByTestId('agenda-body')).toBeInTheDocument()
  })

  it('omits the transcript pane when it is hidden in settings', () => {
    useSettingsStore.setState({ liveTranscriptVisible: false })
    renderStack()
    expect(screen.queryByTestId('left-panel-live-transcript')).not.toBeInTheDocument()
    expect(screen.getByTestId('left-panel-service-flow')).toBeInTheDocument()
    expect(screen.getByTestId('left-panel-library-browser')).toBeInTheDocument()
  })
})
