/**
 * @jest-environment jsdom
 */
import type { DockviewApi, IDockviewPanel } from 'dockview-react'
import {
  applyLiveTranscriptVisibility,
  applySlimTranscriptHeight,
  canCollapseWorkspacePanel,
  canHideWorkspacePanel,
  COLLAPSED_WORKSPACE_PANEL_HEIGHT_PX,
  describeWorkspaceTabContextMenu,
  flushPendingEditorFocusOnReady,
  focusOrRevealWorkspacePanel,
  focusWorkspacePanelContent,
  isWorkspacePanelCollapsed,
  listWorkspaceMenuEntries,
  maximizeWorkspacePanel,
  reconcileCollapsedWorkspacePanels,
  requestEditorFocusOnProjectOpen,
  revealPositionForPanel,
  setWorkspacePanelCollapsed,
  toggleWorkspacePanelCollapsed,
  workspaceActivePanelActions
} from '../../src/renderer/src/workspace/workspacePanelActions'

describe('workspace panel actions (VRS-192)', () => {
  it('builds tab menus with maximize/float and Hide for hideable panels', () => {
    const agenda = describeWorkspaceTabContextMenu('service-flow')
    expect(agenda).toContain('maximize')
    expect(agenda).toContain('float')
    expect(agenda).toContainEqual({ label: 'Hide' })
    expect(agenda).toContain('popout')
  })

  it('includes popout for eligible panels but not live transcript', () => {
    expect(describeWorkspaceTabContextMenu('live-transcript')).not.toContain('popout')
  })

  it('omits Hide for the required editor panel', () => {
    const editor = describeWorkspaceTabContextMenu('editor-viewer')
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
      'Scripture suggestions',
      'Content editor',
      'Output Preview',
      'Media Browser',
      'Service Review',
      'Diagnostics'
    ])
    expect(entries.find((e) => e.id === 'output-preview')?.present).toBe(true)
    expect(entries.find((e) => e.id === 'service-flow')?.present).toBe(false)
    expect(entries.find((e) => e.id === 'diagnostics')?.present).toBe(false)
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

    expect(revealPositionForPanel(api, 'diagnostics')).toEqual({
      referencePanel: 'output-preview',
      direction: 'below'
    })
    const diagnosticsPanel = focusOrRevealWorkspacePanel(api, 'diagnostics')
    expect(diagnosticsPanel.id).toBe('diagnostics')
    expect(panels.size).toBe(3)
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

  it('leaves a portalled menu in control when panel focus runs a frame later', () => {
    document.body.innerHTML =
      '<div data-workspace-panel="media-browser"></div><div role="menu"><button>Rename</button></div>'
    const button = document.querySelector('button')!
    button.focus()
    expect(focusWorkspacePanelContent('media-browser')).toBe(false)
    expect(document.activeElement).toBe(button)
  })

  it('tracks active-panel action enablement when Dockview focus changes', () => {
    expect(workspaceActivePanelActions('editor-viewer')).toEqual({
      canMaximize: true,
      canFloat: true,
      canHide: false,
      title: 'Content editor'
    })
    expect(workspaceActivePanelActions('service-flow')).toEqual({
      canMaximize: true,
      canFloat: true,
      canHide: true,
      title: 'Agenda'
    })
    expect(workspaceActivePanelActions(null).canHide).toBe(false)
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
    expect(constraints.some((c) => c.minimumHeight === 216)).toBe(true)
  })

  it('preserves user-expanded live transcript height when restoring layout', () => {
    const sizes: Array<{ height?: number }> = []
    const panelConstraints: Array<Record<string, number>> = []
    const groupConstraints: Array<Record<string, number>> = []
    const groupElement = document.createElement('div')
    groupElement.setAttribute('data-collapsed', 'true')
    const api = {
      getPanel: (id: string) =>
        id === 'live-transcript'
          ? {
              id,
              group: {
                element: groupElement,
                api: {
                  height: 220,
                  setConstraints: (c: Record<string, number>) => groupConstraints.push(c)
                }
              },
              api: {
                height: 220,
                setSize: (e: { height?: number }) => sizes.push(e),
                setConstraints: (c: Record<string, number>) => panelConstraints.push(c)
              }
            }
          : undefined
    } as unknown as DockviewApi

    applyLiveTranscriptVisibility(api, true, { collapseToDefault: false })
    expect(sizes).toHaveLength(0)
    expect(groupConstraints.some((c) => c.minimumHeight === 216)).toBe(true)
    expect(panelConstraints.some((c) => c.minimumHeight === 216)).toBe(true)
    expect(groupElement.getAttribute('data-collapsed')).toBe('false')
  })

  it('collapses and expands stacked panels via group constraints without closing them', () => {
    expect(canCollapseWorkspacePanel('editor-viewer')).toBe(false)
    expect(canCollapseWorkspacePanel('library-browser')).toBe(true)
    expect(canCollapseWorkspacePanel('service-flow')).toBe(true)

    const groupElement = document.createElement('div')
    const panelConstraints: Array<Record<string, number>> = []
    const groupConstraints: Array<Record<string, number>> = []
    const sizes: Array<{ height?: number }> = []
    const panelApi = {
      height: 280,
      location: { type: 'grid' },
      setConstraints: (c: Record<string, number>) => panelConstraints.push(c),
      setSize: (e: { height?: number }) => {
        sizes.push(e)
        if (typeof e.height === 'number') panelApi.height = e.height
      },
      setActive: (): void => undefined
    }
    const panel = {
      id: 'library-browser',
      group: {
        element: groupElement,
        panels: [{ id: 'library-browser' }],
        api: {
          height: 280,
          setConstraints: (c: Record<string, number>) => groupConstraints.push(c)
        }
      },
      api: panelApi
    } as unknown as IDockviewPanel

    const collapsed = toggleWorkspacePanelCollapsed(panel)
    expect(collapsed).toBe(true)
    expect(isWorkspacePanelCollapsed(panel)).toBe(true)
    expect(groupElement.getAttribute('data-collapsed')).toBe('true')
    expect(groupConstraints[0]).toEqual({
      minimumHeight: COLLAPSED_WORKSPACE_PANEL_HEIGHT_PX,
      maximumHeight: COLLAPSED_WORKSPACE_PANEL_HEIGHT_PX
    })
    expect(sizes[0]).toEqual({ height: COLLAPSED_WORKSPACE_PANEL_HEIGHT_PX })

    const expanded = toggleWorkspacePanelCollapsed(panel)
    expect(expanded).toBe(false)
    expect(isWorkspacePanelCollapsed(panel)).toBe(false)
    expect(groupElement.getAttribute('data-collapsed')).toBe('false')
    expect(groupConstraints[1]).toEqual({
      minimumHeight: 160,
      maximumHeight: Number.MAX_SAFE_INTEGER
    })
    expect(sizes[1]).toEqual({ height: 280 })
  })

  it('auto-expands a collapsed panel when focused or revealed', () => {
    const groupElement = document.createElement('div')
    groupElement.setAttribute('data-collapsed', 'true')
    const setActive = jest.fn()
    const sizes: Array<{ height?: number }> = []
    const panel = {
      id: 'service-flow',
      group: {
        element: groupElement,
        panels: [{ id: 'service-flow' }],
        api: { setConstraints: (): void => undefined }
      },
      api: {
        height: 40,
        location: { type: 'grid' },
        setConstraints: (): void => undefined,
        setSize: (e: { height?: number }) => sizes.push(e),
        setActive
      }
    } as unknown as IDockviewPanel
    const api = {
      getPanel: (id: string) => (id === 'service-flow' ? panel : undefined)
    } as unknown as DockviewApi

    focusOrRevealWorkspacePanel(api, 'service-flow')
    expect(groupElement.getAttribute('data-collapsed')).toBe('false')
    expect(sizes.some((s) => (s.height ?? 0) >= 160)).toBe(true)
    expect(setActive).toHaveBeenCalled()
  })

  it('refuses to collapse floating panels or groups containing editor-viewer', () => {
    const floatingPanel = {
      id: 'service-flow',
      api: { height: 240, location: { type: 'floating' } }
    } as unknown as IDockviewPanel
    expect(setWorkspacePanelCollapsed(floatingPanel, true)).toBe(false)

    const mergedWithEditor = {
      id: 'service-flow',
      group: { panels: [{ id: 'service-flow' }, { id: 'editor-viewer' }] },
      api: { height: 240, location: { type: 'grid' } }
    } as unknown as IDockviewPanel
    expect(setWorkspacePanelCollapsed(mergedWithEditor, true)).toBe(false)
    expect(canCollapseWorkspacePanel('output-preview')).toBe(false)
  })

  it('uses group height rather than panel content height so expand does not shrink by header height', () => {
    const groupElement = document.createElement('div')
    const sizes: Array<{ height?: number }> = []
    const groupApi = { height: 280, setConstraints: (): void => undefined }
    const panelApi = {
      height: 250,
      location: { type: 'grid' },
      setConstraints: (): void => undefined,
      setSize: (e: { height?: number }) => {
        sizes.push(e)
        if (typeof e.height === 'number') {
          groupApi.height = e.height
          panelApi.height = Math.max(0, e.height - 30)
        }
      }
    }
    const panel = {
      id: 'library-browser',
      group: { element: groupElement, panels: [{ id: 'library-browser' }], api: groupApi },
      api: panelApi
    } as unknown as IDockviewPanel

    toggleWorkspacePanelCollapsed(panel)
    toggleWorkspacePanelCollapsed(panel)
    expect(sizes[1]).toEqual({ height: 280 })
  })

  it('reconcileCollapsedWorkspacePanels clears stale data-collapsed when height increases externally', () => {
    const groupElement = document.createElement('div')
    groupElement.setAttribute('data-collapsed', 'true')
    const groupConstraints: Array<Record<string, number>> = []
    const panel = {
      id: 'service-flow',
      group: {
        element: groupElement,
        panels: [{ id: 'service-flow' }],
        api: {
          height: 240,
          setConstraints: (c: Record<string, number>) => groupConstraints.push(c)
        }
      },
      api: {
        height: 210,
        location: { type: 'grid' },
        setConstraints: (): void => undefined,
        setSize: (): void => undefined
      }
    } as unknown as IDockviewPanel

    reconcileCollapsedWorkspacePanels({ panels: [panel] } as unknown as DockviewApi)
    expect(groupElement.getAttribute('data-collapsed')).toBe('false')
    expect(groupConstraints.some((c) => c.minimumHeight === 160)).toBe(true)
  })

  it('maximizeWorkspacePanel expands a collapsed panel before maximizing it', () => {
    const groupElement = document.createElement('div')
    groupElement.setAttribute('data-collapsed', 'true')
    const maximize = jest.fn()
    const panel = {
      id: 'library-browser',
      group: {
        element: groupElement,
        panels: [{ id: 'library-browser' }],
        api: { height: 40, setConstraints: (): void => undefined }
      },
      api: {
        height: 10,
        isMaximized: () => false,
        maximize,
        setConstraints: (): void => undefined,
        setSize: (): void => undefined
      }
    } as unknown as IDockviewPanel

    maximizeWorkspacePanel(panel)
    expect(groupElement.getAttribute('data-collapsed')).toBe('false')
    expect(maximize).toHaveBeenCalled()
  })

  it('accordion-expands an adjacent left-stack sibling instead of collapsing every panel in the column', () => {
    const makePanel = (id: string, collapsed: boolean): IDockviewPanel => {
      const el = document.createElement('div')
      el.setAttribute('data-collapsed', collapsed ? 'true' : 'false')
      const groupApi = {
        height: collapsed ? 40 : 240,
        setConstraints: (): void => undefined
      }
      const p: Record<string, unknown> = {
        id,
        group: { element: el, panels: [{ id }], api: groupApi },
        api: {
          height: collapsed ? 40 : 240,
          location: { type: 'grid' },
          setConstraints: (): void => undefined,
          setSize: (e: { height?: number }) => {
            if (typeof e.height === 'number') {
              groupApi.height = e.height
              ;(p.api as { height: number }).height = e.height
            }
          }
        }
      }
      return p as unknown as IDockviewPanel
    }

    const serviceFlow = makePanel('service-flow', true)
    const libraryBrowser = makePanel('library-browser', false)
    const liveTranscript = makePanel('live-transcript', true)
    const panels = new Map<string, IDockviewPanel>([
      ['service-flow', serviceFlow],
      ['library-browser', libraryBrowser],
      ['live-transcript', liveTranscript]
    ])
    const api = {
      getPanel: (id: string) => panels.get(id),
      panels: [...panels.values()]
    } as unknown as DockviewApi

    const result = toggleWorkspacePanelCollapsed(libraryBrowser, api)
    expect(result).toBe(true)
    expect(isWorkspacePanelCollapsed(libraryBrowser)).toBe(true)
    expect(isWorkspacePanelCollapsed(serviceFlow)).toBe(false)
  })

  it('focuses editor-viewer on project open immediately or defers until Dockview controller is ready', () => {
    const focusOrReveal = jest.fn()
    const onActiveChange = jest.fn()
    const pendingRef = { current: false }

    // Pre-mount project open during boot defers until controller mounts
    requestEditorFocusOnProjectOpen(null, pendingRef, onActiveChange)
    expect(pendingRef.current).toBe(true)
    expect(onActiveChange).toHaveBeenCalledWith('editor-viewer')
    expect(focusOrReveal).not.toHaveBeenCalled()

    flushPendingEditorFocusOnReady(
      { focusOrReveal, getActivePanelId: () => 'service-review' },
      pendingRef,
      onActiveChange
    )
    expect(pendingRef.current).toBe(false)
    expect(focusOrReveal).toHaveBeenCalledWith('editor-viewer')

    // Post-mount project open focuses immediately
    focusOrReveal.mockClear()
    requestEditorFocusOnProjectOpen({ focusOrReveal }, pendingRef, onActiveChange)
    expect(pendingRef.current).toBe(false)
    expect(focusOrReveal).toHaveBeenCalledWith('editor-viewer')
  })
})

describe('slim transcript sizing', () => {
  const panel = (
    height: number
  ): {
    id: string
    minimumHeight: number
    maximumHeight: number
    api: { height: number; setSize: jest.Mock; setConstraints: jest.Mock }
    group: { element: HTMLElement; api: { height: number; setConstraints: jest.Mock } }
  } => ({
    id: 'live-transcript',
    minimumHeight: 120,
    maximumHeight: 500,
    api: { height, setSize: jest.fn(), setConstraints: jest.fn() },
    group: { element: document.createElement('div'), api: { height, setConstraints: jest.fn() } }
  })
  it('temporarily fits the ticker and restores the previous size and constraints', () => {
    const live = panel(270)
    const restore = applySlimTranscriptHeight(live as unknown as IDockviewPanel)
    expect(live.api.setSize).toHaveBeenCalledWith({ height: 88 })
    expect(live.group.api.setConstraints).toHaveBeenCalledWith({
      minimumHeight: 88,
      maximumHeight: 88
    })
    restore()
    expect(live.api.setSize).toHaveBeenLastCalledWith({ height: 270 })
    expect(live.group.api.setConstraints).toHaveBeenLastCalledWith({
      minimumHeight: 120,
      maximumHeight: 500
    })
  })
  it('releases the surviving Media Browser group without resizing the destination when Transcript moves', () => {
    const live = panel(270)
    const source = Object.assign(live.group, {
      panels: [{ id: 'live-transcript' }, { id: 'media-browser' }]
    })
    const resize = jest.fn()
    Object.assign(source.api, { setSize: resize })
    let onMove: (() => void) | undefined
    Object.assign(live.api, {
      onDidGroupChange: (cb: () => void) => {
        onMove = cb
      }
    })
    const restore = applySlimTranscriptHeight(live as unknown as IDockviewPanel)
    source.panels.shift()
    live.group = panel(450).group
    onMove?.()
    expect(source.api.setConstraints).toHaveBeenLastCalledWith({
      minimumHeight: 140,
      maximumHeight: Number.MAX_SAFE_INTEGER
    })
    expect(resize).toHaveBeenCalledWith({ height: 270 })
    restore()
    expect(resize).toHaveBeenCalledTimes(1)
    expect(live.group.api.setConstraints).not.toHaveBeenCalled()
    expect(live.api.setSize).toHaveBeenCalledTimes(1)
  })
  it.each([0, 40])('keeps hidden or collapsed panels at %ipx', (height) => {
    const live = panel(height)
    applySlimTranscriptHeight(live as unknown as IDockviewPanel)()
    expect(live.api.setSize).not.toHaveBeenCalled()
  })
  it('respects manual collapse during detached viewing', () => {
    const live = panel(240)
    const restore = applySlimTranscriptHeight(live as unknown as IDockviewPanel)
    live.group.element.dataset.collapsed = 'true'
    restore()
    expect(live.api.setSize).toHaveBeenCalledTimes(1)
  })
})
