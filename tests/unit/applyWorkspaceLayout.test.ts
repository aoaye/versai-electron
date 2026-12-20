import type { DockviewApi } from 'dockview-react'
import {
  applyWorkspaceLayoutSnapshot,
  captureWorkspaceLayoutDockview
} from '../../src/renderer/src/workspace/applyWorkspaceLayout'
import { migrateLegacyWorkspaceLayout } from '../../src/shared/workspaceLayoutSnapshot'

function createMockApi(options?: { fromJSONThrows?: boolean }): {
  api: DockviewApi
  state: { cleared: number; fromJSONCalls: unknown[]; added: string[]; closed: string[] }
} {
  const state = {
    cleared: 0,
    fromJSONCalls: [] as unknown[],
    added: [] as string[],
    closed: [] as string[]
  }
  const panels = new Map<string, { id: string; api: Record<string, unknown> }>()

  const api = {
    width: 1200,
    height: 800,
    clear: () => {
      state.cleared += 1
      panels.clear()
      state.added = []
      state.closed = []
    },
    fromJSON: (json: unknown) => {
      if (options?.fromJSONThrows) throw new Error('fromJSON-failed')
      state.fromJSONCalls.push(json)
      panels.set('editor-viewer', {
        id: 'editor-viewer',
        api: { setSize: (): void => undefined, setConstraints: (): void => undefined }
      })
    },
    toJSON: () => ({
      panels: { 'editor-viewer': { id: 'editor-viewer' } },
      popoutGroups: [{ id: 'pop' }]
    }),
    getPanel: (id: string) => panels.get(id),
    addPanel: (opts: { id: string }) => {
      const panel = {
        id: opts.id,
        api: {
          close: () => state.closed.push(opts.id),
          setSize: (): void => undefined,
          setConstraints: (): void => undefined,
          setActive: (): void => undefined,
          maximize: (): void => undefined,
          isMaximized: () => false
        }
      }
      panels.set(opts.id, panel)
      state.added.push(opts.id)
      return panel
    },
    panels: []
  } as unknown as DockviewApi

  return { api, state }
}

describe('applyWorkspaceLayoutSnapshot (VRS-193 / VRS-194)', () => {
  it('falls back to default when snapshot is missing', () => {
    const { api, state } = createMockApi()
    const result = applyWorkspaceLayoutSnapshot(api, null)
    expect(result.usedFallback).toBe(true)
    expect(result.reason).toBe('missing-snapshot')
    expect(state.cleared).toBeGreaterThan(0)
    expect(state.added).toContain('editor-viewer')
  })

  it('applies builtin workflow preset markers', () => {
    const { api, state } = createMockApi()
    const result = applyWorkspaceLayoutSnapshot(api, {
      schemaVersion: 1,
      presetOrigin: 'default',
      updatedAt: 1,
      dockview: { __versaiBuiltinPreset: 'media', version: 1 }
    })
    expect(result.ok).toBe(true)
    expect(result.usedFallback).toBe(false)
    expect(state.added.sort()).toEqual([
      'editor-viewer',
      'media-browser',
      'output-preview',
      'service-flow'
    ])
    expect(api.getPanel('live-transcript')).toBeUndefined()
  })

  it('applies legacy migration via buildDefaultDockviewLayout', () => {
    const { api, state } = createMockApi()
    const snap = migrateLegacyWorkspaceLayout({
      leftPanelOrder: ['library-browser', 'service-flow', 'live-transcript'],
      nowMs: 1
    })
    const result = applyWorkspaceLayoutSnapshot(api, snap)
    expect(result.ok).toBe(true)
    expect(result.usedFallback).toBe(false)
    expect(state.added).toContain('library-browser')
    expect(state.added.indexOf('library-browser')).toBeLessThan(state.added.indexOf('service-flow'))
  })

  it('falls back when fromJSON throws', () => {
    const { api, state } = createMockApi({ fromJSONThrows: true })
    const failed = applyWorkspaceLayoutSnapshot(api, {
      schemaVersion: 1,
      presetOrigin: 'custom',
      updatedAt: 1,
      dockview: { panels: { 'editor-viewer': {} } }
    })
    expect(failed.usedFallback).toBe(true)
    expect(failed.reason).toMatch(/fromJSON-failed/)
    expect(state.added).toContain('editor-viewer')
  })

  it('retains popoutGroups in captured Dockview JSON and focuses editor-viewer on restore', () => {
    const { api } = createMockApi()
    const json = captureWorkspaceLayoutDockview(api)
    expect(json.popoutGroups).toEqual([{ id: 'pop' }])
    expect(json.panels).toBeTruthy()
  })

  it('focuses editor-viewer after restoring a saved layout snapshot', () => {
    const setActive = jest.fn()
    const api = {
      clear: (): void => undefined,
      fromJSON: (): void => undefined,
      getPanel: (id: string) =>
        id === 'editor-viewer'
          ? {
              id,
              api: {
                setSize: (): void => undefined,
                setConstraints: (): void => undefined,
                setActive
              }
            }
          : undefined
    } as unknown as DockviewApi

    const res = applyWorkspaceLayoutSnapshot(api, {
      schemaVersion: 1,
      presetOrigin: 'custom',
      updatedAt: 1,
      dockview: { panels: { 'editor-viewer': {}, archive: {} } }
    })
    expect(res.ok).toBe(true)
    expect(setActive).toHaveBeenCalled()
  })
})
