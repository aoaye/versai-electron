/**
 * @jest-environment jsdom
 */
import type { DockviewApi, IDockviewPanel } from 'dockview-react'
import {
  applyLiveTranscriptVisibility,
  canHideWorkspacePanel,
  canMaximizeWorkspacePanel,
  describeWorkspaceTabContextMenu,
  focusOrRevealWorkspacePanel,
  focusWorkspacePanelContent,
  listWorkspaceMenuEntries,
  maximizeWorkspacePanel,
  revealPositionForPanel,
  workspaceActivePanelActions
} from '../../src/renderer/src/workspace/workspacePanelActions'

/**
 * Dockview's `maximize()` no-ops outside the grid, so every maximize surface has
 * to agree on the same location gate or one of them offers a dead control
 * (VRS-327).
 */
describe('maximize location gate (VRS-327)', () => {
  it('allows maximize only for a maximizable panel docked in the grid', () => {
    expect(canMaximizeWorkspacePanel('service-flow', 'grid')).toBe(true)
    expect(canMaximizeWorkspacePanel('service-flow', 'floating')).toBe(false)
    expect(canMaximizeWorkspacePanel('service-flow', 'popout')).toBe(false)
    expect(canMaximizeWorkspacePanel('service-flow', 'edge')).toBe(false)
    expect(canMaximizeWorkspacePanel('doc-song-1', 'grid')).toBe(false)
  })

  it('withholds maximize from the tab context menu outside the grid', () => {
    expect(describeWorkspaceTabContextMenu('service-flow', 'grid')).toContain('maximize')
    for (const location of ['floating', 'popout'] as const) {
      const items = describeWorkspaceTabContextMenu('service-flow', location)
      expect(items).not.toContain('maximize')
      // Float/pop-out stay available; only maximize is location-gated.
      expect(items).toContain('popout')
    }
  })

  it('withholds maximize from the Workspace menu outside the grid', () => {
    expect(workspaceActivePanelActions('service-flow', 'grid').canMaximize).toBe(true)
    expect(workspaceActivePanelActions('service-flow', 'floating').canMaximize).toBe(false)
    expect(workspaceActivePanelActions('service-flow', 'popout').canFloat).toBe(true)
  })

  it('does not attempt to maximize a floating group even if a caller asks', () => {
    const maximize = jest.fn()
    const panel = {
      id: 'service-flow',
      api: { location: { type: 'floating' }, isMaximized: () => false, maximize }
    } as unknown as IDockviewPanel
    maximizeWorkspacePanel(panel)
    expect(maximize).not.toHaveBeenCalled()
  })

  it('still restores a maximized group regardless of the entry gate', () => {
    const exitMaximized = jest.fn()
    const panel = {
      id: 'service-flow',
      api: { location: { type: 'grid' }, isMaximized: () => true, exitMaximized }
    } as unknown as IDockviewPanel
    maximizeWorkspacePanel(panel)
    expect(exitMaximized).toHaveBeenCalledTimes(1)
  })
})

describe('workspace panel actions (VRS-192)', () => {
  it('builds tab menus with maximize/float and Hide for hideable panels', () => {
    const agenda = describeWorkspaceTabContextMenu('service-flow', 'grid')
    expect(agenda).toContain('maximize')
    expect(agenda).toContain('float')
    expect(agenda).toContainEqual({ label: 'Hide' })
    expect(agenda).toContain('popout')
  })

  it('includes popout for eligible panels but not live transcript', () => {
    expect(describeWorkspaceTabContextMenu('live-transcript', 'grid')).not.toContain('popout')
  })

  it('omits Hide for the required editor panel', () => {
    const editor = describeWorkspaceTabContextMenu('editor-viewer', 'grid')
    expect(editor).toContain('maximize')
    expect(editor).toContain('float')
    expect(editor).not.toContainEqual({ label: 'Hide' })
    expect(canHideWorkspacePanel('editor-viewer')).toBe(false)
    expect(canHideWorkspacePanel('output-preview')).toBe(true)
  })

  it('lists Workspace menu entries with registry titles and presence', () => {
    const entries = listWorkspaceMenuEntries(new Set(['editor-viewer', 'output-preview']))
    expect(entries.map((e) => e.title)).toEqual([
      'Agenda',
      'Library',
      'Live transcript',
      'Editor / Viewer',
      'Output Preview',
      'Media Browser',
      'Service Review',
      'Archive'
    ])
    expect(entries.find((e) => e.id === 'output-preview')?.present).toBe(true)
    expect(entries.find((e) => e.id === 'service-flow')?.present).toBe(false)
    expect(entries.some((e) => e.title === 'Output')).toBe(false)
  })

  it('reveals a missing panel beside a stable neighbor without duplicating', () => {
    const panels = new Map<string, IDockviewPanel>()
    const api = {
      getPanel: (id: string) => panels.get(id),
      addPanel: (opts: { id: string }) => {
        if (panels.has(opts.id)) throw new Error(`dup ${opts.id}`)
        const panel = {
          id: opts.id,
          api: { setActive: (): void => undefined }
        } as unknown as IDockviewPanel
        panels.set(opts.id, panel)
        return panel
      }
    } as unknown as DockviewApi

    panels.set('editor-viewer', {
      id: 'editor-viewer',
      api: { setActive: (): void => undefined }
    } as unknown as IDockviewPanel)

    expect(revealPositionForPanel(api, 'output-preview')).toEqual({
      referencePanel: 'editor-viewer',
      direction: 'right'
    })

    const revealed = focusOrRevealWorkspacePanel(api, 'output-preview')
    expect(revealed.id).toBe('output-preview')
    expect(() => focusOrRevealWorkspacePanel(api, 'output-preview')).not.toThrow()
    expect(panels.size).toBe(2)
  })

  it('does not steal focus from an already-focused descendant control', () => {
    document.body.innerHTML = `
      <div data-workspace-panel="editor-viewer" tabindex="-1">
        <input id="inside" />
      </div>
    `
    const input = document.getElementById('inside') as HTMLInputElement
    input.focus()
    expect(document.activeElement).toBe(input)
    expect(focusWorkspacePanelContent('editor-viewer', document, input)).toBe(false)
    expect(document.activeElement).toBe(input)
  })

  it('tracks active-panel action enablement when Dockview focus changes', () => {
    expect(workspaceActivePanelActions('editor-viewer', 'grid')).toEqual({
      canMaximize: true,
      canFloat: true,
      canHide: false,
      title: 'Editor / Viewer'
    })
    expect(workspaceActivePanelActions('service-flow', 'grid')).toEqual({
      canMaximize: true,
      canFloat: true,
      canHide: true,
      title: 'Agenda'
    })
    expect(workspaceActivePanelActions(null, 'grid').canHide).toBe(false)
  })

  it('applies live transcript visibility without requiring remount', () => {
    const sizes: Array<{ height?: number }> = []
    const constraints: Array<Record<string, number>> = []
    const api = {
      getPanel: (id: string) =>
        id === 'live-transcript'
          ? {
              id,
              api: {
                setSize: (e: { height?: number }) => sizes.push(e),
                setConstraints: (c: Record<string, number>) => constraints.push(c)
              }
            }
          : undefined
    } as unknown as DockviewApi

    applyLiveTranscriptVisibility(api, false)
    expect(sizes.some((s) => s.height === 0)).toBe(true)
    expect(constraints.some((c) => c.maximumHeight === 0)).toBe(true)

    sizes.length = 0
    constraints.length = 0
    applyLiveTranscriptVisibility(api, true)
    expect(sizes.some((s) => s.height === 40)).toBe(true)
    expect(constraints.some((c) => c.minimumHeight === 120)).toBe(true)
  })
})
