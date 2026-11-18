/**
 * @jest-environment jsdom
 */
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { IDockviewPanelHeaderProps } from 'dockview-react'
import { getWorkspacePanelDefinition, isWorkspacePanelId } from '../../src/shared/workspacePanels'
import { VersaiDockviewTab } from '../../src/renderer/src/workspace/VersaiDockviewTab'
import {
  canCollapseWorkspacePanel,
  canHideWorkspacePanel
} from '../../src/renderer/src/workspace/workspacePanelActions'

function createTabProps(
  id: string,
  height = 240,
  isActive = true
): {
  props: IDockviewPanelHeaderProps
  emitLayoutChange: () => void
  setHeight: (next: number) => void
} {
  let layoutListener: (() => void) | null = null
  const disposable = { dispose: () => undefined }
  const groupApi = { height }
  const api = {
    id,
    title: id,
    isActive,
    isPinned: false,
    height,
    group: { api: groupApi },
    onDidTitleChange: () => disposable,
    onDidChangePinned: () => disposable,
    onDidDimensionsChange: () => disposable,
    onDidGroupChange: () => disposable,
    onDidActiveChange: () => disposable,
    onDidParametersChange: () => disposable,
    close: () => undefined
  }
  const props: IDockviewPanelHeaderProps = {
    api: api as unknown as IDockviewPanelHeaderProps['api'],
    containerApi: {
      onDidLayoutChange: (cb: () => void) => {
        layoutListener = cb
        return disposable
      }
    } as unknown as IDockviewPanelHeaderProps['containerApi'],
    params: {}
  }
  return {
    props,
    emitLayoutChange: () => layoutListener?.(),
    setHeight: (next: number) => {
      api.height = next
      groupApi.height = next
    }
  }
}

describe('Versai Dockview tab chrome policy (VRS-196)', () => {
  it('resolves registry titles for workspace panel ids', () => {
    expect(getWorkspacePanelDefinition('service-flow').title).toBe('Agenda')
    expect(getWorkspacePanelDefinition('library-browser').title).toBe('Library')
    expect(getWorkspacePanelDefinition('live-transcript').title).toBe('Live transcript')
  })

  it('allows hide control only for hideable panels', () => {
    expect(canHideWorkspacePanel('service-flow')).toBe(true)
    expect(canHideWorkspacePanel('editor-viewer')).toBe(false)
    expect(isWorkspacePanelId('unknown')).toBe(false)
  })

  it('allows collapsing vertically stacked panels but never editor-viewer or output-preview', () => {
    expect(canCollapseWorkspacePanel('service-flow')).toBe(true)
    expect(canCollapseWorkspacePanel('library-browser')).toBe(true)
    expect(canCollapseWorkspacePanel('live-transcript')).toBe(true)
    expect(canCollapseWorkspacePanel('media-browser')).toBe(true)
    expect(canCollapseWorkspacePanel('editor-viewer')).toBe(false)
    expect(canCollapseWorkspacePanel('output-preview')).toBe(false)
    expect(canCollapseWorkspacePanel('service-review')).toBe(false)
    expect(canCollapseWorkspacePanel('archive')).toBe(false)
  })

  it('renders a collapse/expand toggle on collapsible tabs and invokes callback', () => {
    const onToggleCollapse = jest.fn(() => true)
    const lib = createTabProps('library-browser', 240)
    const { rerender } = render(
      <VersaiDockviewTab {...lib.props} onToggleCollapsePanel={onToggleCollapse} />
    )
    const btn = screen.getByTestId('dockview-tab-collapse-library-browser')
    expect(btn.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(btn)
    expect(onToggleCollapse).toHaveBeenCalledWith('library-browser')
    expect(btn.getAttribute('aria-expanded')).toBe('false')

    const editor = createTabProps('editor-viewer', 500)
    rerender(<VersaiDockviewTab {...editor.props} onToggleCollapsePanel={onToggleCollapse} />)
    expect(screen.queryByTestId('dockview-tab-collapse-editor-viewer')).toBeNull()
  })

  it('syncs collapse state on inactive tabs when container layout changes', () => {
    const { props, emitLayoutChange, setHeight } = createTabProps('service-flow', 240, false)
    render(<VersaiDockviewTab {...props} onToggleCollapsePanel={() => true} />)
    const btn = screen.getByTestId('dockview-tab-collapse-service-flow')
    expect(btn.getAttribute('aria-expanded')).toBe('true')

    act(() => {
      setHeight(40)
      emitLayoutChange()
    })
    expect(btn.getAttribute('aria-expanded')).toBe('false')
  })
})
