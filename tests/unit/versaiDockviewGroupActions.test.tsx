/**
 * @jest-environment jsdom
 */
import { render, screen, fireEvent } from '@testing-library/react'
import type { IDockviewHeaderActionsProps } from 'dockview-react'
import { VersaiDockviewGroupActions } from '../../src/renderer/src/workspace/VersaiDockviewGroupActions'
import { workspaceGroupHeaderActions } from '../../src/renderer/src/workspace/workspacePanelActions'

type Overrides = {
  panelId?: string | null
  locationType?: 'grid' | 'floating' | 'popout' | 'edge'
  hasMaximizedGroup?: boolean
  addPopoutGroup?: jest.Mock
  exitMaximizedGroup?: jest.Mock
  maximize?: jest.Mock
  moveTo?: jest.Mock
}

function makeProps(overrides: Overrides = {}): IDockviewHeaderActionsProps {
  const {
    panelId = 'service-flow',
    locationType = 'grid',
    hasMaximizedGroup = false,
    addPopoutGroup = jest.fn(() => Promise.resolve(true)),
    exitMaximizedGroup = jest.fn(),
    maximize = jest.fn(),
    moveTo = jest.fn()
  } = overrides

  const activePanel = panelId
    ? {
        id: panelId,
        api: {
          isMaximized: () => hasMaximizedGroup,
          maximize,
          exitMaximized: jest.fn()
        }
      }
    : undefined

  return {
    api: {
      location: { type: locationType },
      onDidLocationChange: () => ({ dispose: () => undefined }),
      moveTo
    },
    containerApi: {
      hasMaximizedGroup: () => hasMaximizedGroup,
      exitMaximizedGroup,
      onDidMaximizedGroupChange: () => ({ dispose: () => undefined }),
      addPopoutGroup
    },
    panels: activePanel ? [activePanel] : [],
    activePanel,
    isGroupActive: true,
    group: { id: 'group-1' },
    headerPosition: 'top',
    location: { type: locationType }
  } as unknown as IDockviewHeaderActionsProps
}

describe('workspaceGroupHeaderActions policy (VRS-327)', () => {
  it('allows maximize and pop-out for a fully capable panel', () => {
    expect(workspaceGroupHeaderActions('service-flow')).toEqual({
      canMaximize: true,
      canPopOut: true,
      title: 'Agenda'
    })
  })

  it('forbids pop-out for the live transcript', () => {
    const actions = workspaceGroupHeaderActions('live-transcript')
    expect(actions.canMaximize).toBe(true)
    expect(actions.canPopOut).toBe(false)
  })

  it('returns no actions for document panels and unknown ids', () => {
    for (const id of ['doc-abc123', 'not-a-panel', undefined, null]) {
      expect(workspaceGroupHeaderActions(id)).toEqual({
        canMaximize: false,
        canPopOut: false,
        title: null
      })
    }
  })
})

describe('VersaiDockviewGroupActions (VRS-327)', () => {
  it('renders maximize and pop-out for an eligible workspace panel', () => {
    render(<VersaiDockviewGroupActions {...makeProps()} />)
    expect(screen.getByLabelText('Maximize Agenda')).toBeTruthy()
    expect(screen.getByLabelText('Pop out Agenda')).toBeTruthy()
  })

  it('omits the pop-out control when the panel is not pop-out eligible', () => {
    render(<VersaiDockviewGroupActions {...makeProps({ panelId: 'live-transcript' })} />)
    expect(screen.getByLabelText('Maximize Live transcript')).toBeTruthy()
    expect(screen.queryByLabelText('Pop out Live transcript')).toBeNull()
  })

  it('renders nothing for a document panel group', () => {
    render(<VersaiDockviewGroupActions {...makeProps({ panelId: 'doc-song-1' })} />)
    expect(screen.queryByTestId('dockview-group-actions')).toBeNull()
  })

  it('renders nothing when the group has no active panel', () => {
    render(<VersaiDockviewGroupActions {...makeProps({ panelId: null })} />)
    expect(screen.queryByTestId('dockview-group-actions')).toBeNull()
  })

  it('renders nothing for edge (auto-hide) groups', () => {
    render(<VersaiDockviewGroupActions {...makeProps({ locationType: 'edge' })} />)
    expect(screen.queryByTestId('dockview-group-actions')).toBeNull()
  })

  it('shows a restore affordance while a group is maximized', () => {
    render(<VersaiDockviewGroupActions {...makeProps({ hasMaximizedGroup: true })} />)
    const button = screen.getByLabelText('Restore Agenda')
    expect(button.getAttribute('aria-pressed')).toBe('true')
  })

  it('offers redock instead of pop-out when already popped out', () => {
    render(<VersaiDockviewGroupActions {...makeProps({ locationType: 'popout' })} />)
    expect(screen.getByLabelText('Dock Agenda back')).toBeTruthy()
    expect(screen.queryByLabelText('Pop out Agenda')).toBeNull()
  })

  it('maximizes through the shared policy helper', () => {
    const maximize = jest.fn()
    render(<VersaiDockviewGroupActions {...makeProps({ maximize })} />)
    fireEvent.click(screen.getByLabelText('Maximize Agenda'))
    expect(maximize).toHaveBeenCalledTimes(1)
  })

  it('exits an existing maximized group instead of stacking maximize', () => {
    const exitMaximizedGroup = jest.fn()
    const maximize = jest.fn()
    render(
      <VersaiDockviewGroupActions
        {...makeProps({ hasMaximizedGroup: true, exitMaximizedGroup, maximize })}
      />
    )
    fireEvent.click(screen.getByLabelText('Restore Agenda'))
    expect(exitMaximizedGroup).toHaveBeenCalledTimes(1)
    expect(maximize).not.toHaveBeenCalled()
  })

  it('pops the group out through the container api', () => {
    const addPopoutGroup = jest.fn(() => Promise.resolve(true))
    render(<VersaiDockviewGroupActions {...makeProps({ addPopoutGroup })} />)
    fireEvent.click(screen.getByLabelText('Pop out Agenda'))
    expect(addPopoutGroup).toHaveBeenCalledTimes(1)
  })

  it('docks a popped-out group back instead of opening another window', () => {
    const moveTo = jest.fn()
    const addPopoutGroup = jest.fn(() => Promise.resolve(true))
    render(
      <VersaiDockviewGroupActions
        {...makeProps({ locationType: 'popout', moveTo, addPopoutGroup })}
      />
    )
    fireEvent.click(screen.getByLabelText('Dock Agenda back'))
    expect(moveTo).toHaveBeenCalledTimes(1)
    expect(addPopoutGroup).not.toHaveBeenCalled()
  })

  it('does not let action clicks start a group drag', () => {
    render(<VersaiDockviewGroupActions {...makeProps()} />)
    const button = screen.getByLabelText('Maximize Agenda')
    const event = new MouseEvent('pointerdown', { bubbles: true, cancelable: true })
    const stopPropagation = jest.spyOn(event, 'stopPropagation')
    button.dispatchEvent(event)
    expect(stopPropagation).toHaveBeenCalled()
  })
})
