import {
  buildAutosaveSnapshot,
  classifyItemsChange,
  AutosaveEngine
} from '../../src/renderer/src/autosave'
import type { ProjectItem } from '../../src/shared/types'

const baseItem = (id: string, overrides: Partial<ProjectItem> = {}): ProjectItem => ({
  id,
  title: `Item ${id}`,
  type: 'song',
  ...overrides
})

describe('buildAutosaveSnapshot', () => {
  it('builds a versioned snapshot with session slice', () => {
    const snap = buildAutosaveSnapshot({
      project: { id: 'p1', name: 'Sunday', path: '/plans/Sunday', lastModified: 1 },
      items: [baseItem('a')],
      slidesByItemId: { a: [{ id: 'a-1', text: 'Hello' }] },
      session: {
        activeId: 'a',
        liveId: 'a',
        activeSlideId: 'a-1',
        liveSlideId: 'a-1',
        selectedTab: 'library',
        panelStates: {
          left: { collapsed: false, sizePct: 26 },
          right: { collapsed: true, sizePct: 24 },
          bottom: { collapsed: false, sizePct: 30 }
        }
      },
      savedAt: 42
    })
    expect(snap.version).toBe(1)
    expect(snap.savedAt).toBe(42)
    expect(snap.session.activeSlideId).toBe('a-1')
    expect(snap.slidesByItemId.a[0].text).toBe('Hello')
  })

  it('includes normalized workspaceLayout in the session slice (VRS-193)', () => {
    const snap = buildAutosaveSnapshot({
      project: null,
      items: [],
      slidesByItemId: {},
      session: {
        activeId: '',
        liveId: '',
        activeSlideId: '',
        liveSlideId: '',
        workspaceLayout: {
          schemaVersion: 1,
          presetOrigin: 'custom',
          updatedAt: 7,
          dockview: {
            panels: { 'editor-viewer': { id: 'editor-viewer' } },
            grid: {}
          }
        }
      },
      savedAt: 1
    })
    expect(snap.session.workspaceLayout?.presetOrigin).toBe('custom')
    expect(snap.session.workspaceLayout?.updatedAt).toBe(7)
  })

  it('includes previewSource and documentRecovery when provided (VRS-201)', () => {
    const previewSource = {
      kind: 'scripture' as const,
      sourceId: 'john-3-16',
      title: 'John 3:16',
      sourceRevision: 'a:b',
      capturedAt: 5
    }
    const documentRecovery = {
      schemaVersion: 1 as const,
      savedAt: 6,
      sessions: []
    }
    const snap = buildAutosaveSnapshot({
      project: null,
      items: [],
      slidesByItemId: {},
      session: {
        activeId: '',
        liveId: '',
        activeSlideId: '',
        liveSlideId: '',
        previewSource,
        activeDocumentSessionId: 'sess-1'
      },
      documentRecovery,
      savedAt: 1
    })
    expect(snap.session.previewSource?.kind).toBe('scripture')
    expect(snap.session.activeDocumentSessionId).toBe('sess-1')
    expect(snap.documentRecovery?.savedAt).toBe(6)
  })
})

describe('classifyItemsChange', () => {
  it('treats length / id / type / title changes as immediate', () => {
    const a = [baseItem('1'), baseItem('2')]
    expect(classifyItemsChange(a, [baseItem('1')])).toBe('immediate')
    expect(classifyItemsChange(a, [baseItem('2'), baseItem('1')])).toBe('immediate')
    expect(classifyItemsChange(a, [baseItem('1'), baseItem('2', { type: 'media' })])).toBe(
      'immediate'
    )
    expect(classifyItemsChange(a, [baseItem('1'), baseItem('2', { title: 'Renamed' })])).toBe(
      'immediate'
    )
  })

  it('treats notes-only edits as debounced', () => {
    const prev = [baseItem('1', { notes: '' })]
    const next = [baseItem('1', { notes: 'Speak slowly' })]
    expect(classifyItemsChange(prev, next)).toBe('debounced')
  })
})

describe('AutosaveEngine', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('debounces editor-tier writes and flushes once', async () => {
    const write = jest.fn(async () => ({ success: true }))
    const statuses: string[] = []
    const engine = new AutosaveEngine({
      debounceMs: 500,
      getSnapshot: () =>
        buildAutosaveSnapshot({
          project: null,
          items: [],
          slidesByItemId: {},
          session: { activeId: '', liveId: '', activeSlideId: '', liveSlideId: '' }
        }),
      write,
      onStatus: (s) => statuses.push(s)
    })

    engine.schedule('debounced')
    engine.schedule('debounced')
    expect(write).not.toHaveBeenCalled()

    jest.advanceTimersByTime(500)
    await Promise.resolve()
    await Promise.resolve()

    expect(write).toHaveBeenCalledTimes(1)
    expect(statuses).toContain('saving')
    expect(statuses).toContain('saved')
    engine.dispose()
  })

  it('immediate tier flushes without waiting for debounce', async () => {
    const write = jest.fn(async () => ({ success: true }))
    const engine = new AutosaveEngine({
      debounceMs: 5000,
      getSnapshot: () =>
        buildAutosaveSnapshot({
          project: null,
          items: [],
          slidesByItemId: {},
          session: { activeId: '', liveId: '', activeSlideId: '', liveSlideId: '' }
        }),
      write
    })

    engine.schedule('debounced')
    engine.schedule('immediate')
    await Promise.resolve()
    await Promise.resolve()

    expect(write).toHaveBeenCalledTimes(1)
    engine.dispose()
  })
})
