import type { DockviewApi } from 'dockview-react'
import { buildWorkflowLayout } from '../../src/renderer/src/workspace/buildWorkflowLayout'

function createMockApi(): {
  api: DockviewApi
  closed: string[]
  sizes: Array<{ id: string; width?: number; height?: number }>
} {
  const closed: string[] = []
  const sizes: Array<{ id: string; width?: number; height?: number }> = []
  const panels = new Map<string, { id: string; api: Record<string, unknown> }>()

  const makePanel = (id: string): { id: string; api: Record<string, unknown> } => ({
    id,
    api: {
      close: () => closed.push(id),
      setSize: (size: { width?: number; height?: number }) => sizes.push({ id, ...size }),
      setConstraints: (): void => undefined,
      setActive: (): void => undefined,
      maximize: (): void => undefined,
      isMaximized: () => false
    }
  })

  const api = {
    width: 1200,
    height: 800,
    getPanel: (id: string) => panels.get(id),
    addPanel: (opts: { id: string }) => {
      const panel = makePanel(opts.id)
      panels.set(opts.id, panel)
      return panel
    },
    panels: []
  } as unknown as DockviewApi

  return { api, closed, sizes }
}

describe('buildWorkflowLayout (VRS-194)', () => {
  it('builds default-live with all singleton panels', () => {
    const { api } = createMockApi()
    buildWorkflowLayout(api, 'default-live')
    expect(
      [
        'editor-viewer',
        'output-preview',
        'media-browser',
        'service-flow',
        'library-browser',
        'live-transcript'
      ].every((id) => Boolean(api.getPanel(id)))
    ).toBe(true)
  })

  it('keeps media-browser for planning-editing', () => {
    const { api } = createMockApi()
    buildWorkflowLayout(api, 'planning-editing')
    expect(api.getPanel('media-browser')).toBeTruthy()
    expect(api.getPanel('editor-viewer')).toBeTruthy()
  })

  it('emphasizes library for scripture workflow', () => {
    const { api, sizes } = createMockApi()
    buildWorkflowLayout(api, 'scripture')
    expect(api.getPanel('service-flow')).toBeUndefined()
    expect(api.getPanel('media-browser')).toBeUndefined()
    expect(sizes.some((s) => s.id === 'library-browser' && (s.width ?? 0) > 300)).toBe(true)
  })
})
