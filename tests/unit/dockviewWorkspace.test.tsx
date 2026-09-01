/**
 * @jest-environment jsdom
 */
import { render, screen, waitFor } from '@testing-library/react'
import { DockviewWorkspace } from '../../src/renderer/src/workspace/DockviewWorkspace'
import { buildDefaultDockviewLayout } from '../../src/renderer/src/workspace/buildDefaultDockviewLayout'
import type { DockviewApi } from 'dockview-react'

describe('Dockview workspace foundation (VRS-191)', () => {
  it('buildDefaultDockviewLayout adds each singleton once', () => {
    const panels = new Map<string, unknown>()
    const api = {
      getPanel: (id: string) => panels.get(id) ?? undefined,
      addPanel: (opts: { id: string }) => {
        if (panels.has(opts.id)) throw new Error(`dup ${opts.id}`)
        const panel = {
          id: opts.id,
          api: {
            setSize: (): void => undefined,
            setConstraints: (): void => undefined
          }
        }
        panels.set(opts.id, panel)
        return panel
      }
    } as unknown as DockviewApi

    buildDefaultDockviewLayout(api)
    expect([...panels.keys()].sort()).toEqual(
      [
        'editor-viewer',
        'library-browser',
        'live-transcript',
        'media-browser',
        'output-preview',
        'service-flow'
      ].sort()
    )
    expect(() => buildDefaultDockviewLayout(api)).toThrow(/Duplicate/)
  })

  it('renders Dockview shell with all six panel hosts', async () => {
    render(
      <div style={{ width: 1200, height: 800 }}>
        <DockviewWorkspace
          panels={{
            'service-flow': <div>Agenda panel</div>,
            'library-browser': <div>Library panel</div>,
            'live-transcript': <div>Transcript panel</div>,
            'editor-viewer': <div>Editor panel</div>,
            'output-preview': <div>Preview panel</div>,
            'media-browser': <div>Media panel</div>
          }}
        />
      </div>
    )
    expect(screen.getByTestId('dockview-workspace')).toBeTruthy()
    await waitFor(() => {
      for (const id of [
        'service-flow',
        'library-browser',
        'live-transcript',
        'editor-viewer',
        'output-preview',
        'media-browser'
      ]) {
        expect(screen.getByTestId(`workspace-panel-${id}`)).toBeTruthy()
      }
      expect(screen.getByText('Agenda panel')).toBeTruthy()
      expect(screen.getByText('Editor panel')).toBeTruthy()
      expect(screen.getByText('Media panel')).toBeTruthy()
    })
  })

  it('collapses live transcript height when defaultCollapsed and when hidden', () => {
    const sizes: Array<{ id: string; height?: number }> = []
    const panels = new Map<
      string,
      { id: string; api: { setSize: (e: { height?: number }) => void; setConstraints: () => void } }
    >()
    const api = {
      getPanel: (id: string) => panels.get(id),
      addPanel: (opts: { id: string }) => {
        const panel = {
          id: opts.id,
          api: {
            setSize: (e: { height?: number }) => sizes.push({ id: opts.id, height: e.height }),
            setConstraints: (): void => undefined
          }
        }
        panels.set(opts.id, panel)
        return panel
      }
    } as unknown as DockviewApi

    buildDefaultDockviewLayout(api, { liveTranscriptVisible: true })
    expect(sizes.some((s) => s.id === 'live-transcript' && s.height === 40)).toBe(true)

    sizes.length = 0
    panels.clear()
    buildDefaultDockviewLayout(api, { liveTranscriptVisible: false })
    expect(sizes.some((s) => s.id === 'live-transcript' && s.height === 0)).toBe(true)
  })
})
