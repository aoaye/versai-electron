import { fireEvent, render, screen } from '@testing-library/react'
import { WorkspaceLayout } from '../../src/renderer/src/components/ui/WorkspaceLayout'

describe('WorkspaceLayout', () => {
  it('renders three keyboard-accessible separators and panel toggles', () => {
    render(
      <div style={{ width: 1200, height: 800 }}>
        <WorkspaceLayout
          left={<div>left</div>}
          topCenter={<div>preview</div>}
          bottomCenter={<div>editor</div>}
          bottom={<div>browser</div>}
        />
      </div>
    )

    expect(screen.getAllByRole('separator')).toHaveLength(3)
    expect(screen.getByLabelText('Collapse left panel')).toBeInTheDocument()
    expect(screen.getByLabelText('Collapse right panel')).toBeInTheDocument()
    expect(screen.getByLabelText('Collapse bottom panel')).toBeInTheDocument()
    expect(screen.getByTestId('workspace-left-handle')).toBeInTheDocument()
    expect(screen.getByTestId('workspace-right-handle')).toBeInTheDocument()
    expect(screen.getByTestId('workspace-bottom-handle')).toBeInTheDocument()
  })

  it('calls collapse handlers when toggle buttons are pressed', () => {
    const onLeftCollapseChange = jest.fn()
    const onTopCenterCollapseChange = jest.fn()
    const onBottomCollapseChange = jest.fn()

    render(
      <WorkspaceLayout
        left={<div>left</div>}
        topCenter={<div>preview</div>}
        bottomCenter={<div>editor</div>}
        bottom={<div>browser</div>}
        onLeftCollapseChange={onLeftCollapseChange}
        onTopCenterCollapseChange={onTopCenterCollapseChange}
        onBottomCollapseChange={onBottomCollapseChange}
      />
    )

    fireEvent.click(screen.getByLabelText('Collapse left panel'))
    fireEvent.click(screen.getByLabelText('Collapse right panel'))
    fireEvent.click(screen.getByLabelText('Collapse bottom panel'))

    expect(onLeftCollapseChange).toHaveBeenCalledWith(true)
    expect(onTopCenterCollapseChange).toHaveBeenCalledWith(true)
    expect(onBottomCollapseChange).toHaveBeenCalledWith(true)
  })

  it('does not keep collapsed pane content mounted', () => {
    render(
      <WorkspaceLayout
        left={<div>left-content</div>}
        topCenter={<div>preview-content</div>}
        bottomCenter={<div>editor</div>}
        bottom={<div>browser-content</div>}
        leftCollapsed
        topCenterCollapsed
        bottomCollapsed
      />
    )

    expect(screen.queryByText('left-content')).not.toBeInTheDocument()
    expect(screen.queryByText('preview-content')).not.toBeInTheDocument()
    expect(screen.queryByText('browser-content')).not.toBeInTheDocument()
    expect(screen.getByText('editor')).toBeInTheDocument()
  })

  it('keeps left pane children mounted when the pane is expanded', () => {
    render(
      <WorkspaceLayout
        left={<div>agenda-and-library</div>}
        topCenter={<div>preview</div>}
        bottomCenter={<div>editor</div>}
        bottom={<div>browser</div>}
      />
    )

    expect(screen.getByText('agenda-and-library')).toBeInTheDocument()
    expect(screen.getByLabelText('Collapse left panel')).toBeInTheDocument()
  })
})
