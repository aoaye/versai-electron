import type { AutosaveSnapshot } from '../../src/shared/types'
import {
  applySessionRestore,
  buildSessionRestorePlan,
  formatAutosaveSavedAt
} from '../../src/renderer/src/autosave/restoreSession'

function sampleSnapshot(overrides?: Partial<AutosaveSnapshot>): AutosaveSnapshot {
  return {
    version: 1,
    savedAt: 1_700_000_000_000,
    project: {
      id: 'p1',
      name: 'Sunday',
      path: 'C:/plans/Sunday',
      lastModified: 1
    },
    items: [
      { id: 'opening', title: 'Welcome', type: 'other' },
      { id: 'song1', title: 'Song', type: 'song' }
    ],
    slidesByItemId: {
      opening: [{ id: 'o1', text: 'Welcome' }],
      song1: [
        { id: 's1', text: 'Verse 1' },
        { id: 's2', text: 'Verse 2' }
      ]
    },
    session: {
      activeId: 'song1',
      liveId: 'opening',
      activeSlideId: 's2',
      liveSlideId: 'o1',
      selectedTab: 'library',
      panelStates: {
        left: { collapsed: true, sizePct: 22 },
        right: { collapsed: false, sizePct: 28 },
        bottom: { collapsed: true, sizePct: 34 }
      }
    },
    ...overrides
  }
}

describe('buildSessionRestorePlan', () => {
  it('maps project, items, slides, and full session selection', () => {
    const plan = buildSessionRestorePlan(sampleSnapshot())

    expect(plan.project?.name).toBe('Sunday')
    expect(plan.items.map((i) => i.id)).toEqual(['opening', 'song1'])
    expect(plan.activeId).toBe('song1')
    expect(plan).not.toHaveProperty('liveId')
    expect(plan).not.toHaveProperty('liveOutputText')
    expect(plan.previewSlides.map((s) => s.id)).toEqual(['s1', 's2'])
    expect(plan.activeSlideId).toBe('s2')
    expect(plan.selectedTab).toBe('library')
    expect(plan.panelStates).toEqual({
      left: { collapsed: true, sizePct: 22 },
      right: { collapsed: false, sizePct: 28 },
      bottom: { collapsed: true, sizePct: 34 }
    })
    // Pre-VRS-193 autosaves omit workspaceLayout — do not synthesize one from panelStates.
    expect(plan.workspaceLayout).toBeUndefined()
    expect(plan.hasUnsavedChanges).toBe(true)
  })

  it('prefers session workspaceLayout over legacy panelStates migration', () => {
    const plan = buildSessionRestorePlan(
      sampleSnapshot({
        session: {
          activeId: 'song1',
          liveId: 'opening',
          activeSlideId: 's2',
          liveSlideId: 'o1',
          selectedTab: 'library',
          panelStates: {
            left: { collapsed: true, sizePct: 22 },
            right: { collapsed: false, sizePct: 28 },
            bottom: { collapsed: true, sizePct: 34 }
          },
          workspaceLayout: {
            schemaVersion: 1,
            presetOrigin: 'custom',
            updatedAt: 9,
            dockview: {
              panels: { 'editor-viewer': { id: 'editor-viewer' } },
              grid: {}
            }
          }
        }
      })
    )
    expect(plan.workspaceLayout?.presetOrigin).toBe('custom')
    expect(plan.workspaceLayout?.updatedAt).toBe(9)
  })

  it('migrates legacy boolean panelStates from crash snapshots', () => {
    const plan = buildSessionRestorePlan(
      sampleSnapshot({
        session: {
          activeId: 'song1',
          liveId: 'opening',
          activeSlideId: 's2',
          liveSlideId: 'o1',
          selectedTab: 'library',
          panelStates: {
            leftCollapsed: true,
            topCenterCollapsed: false,
            bottomCollapsed: true
          } as never
        }
      })
    )

    expect(plan.panelStates).toEqual({
      left: { collapsed: true, sizePct: 26 },
      right: { collapsed: false, sizePct: 24 },
      bottom: { collapsed: true, sizePct: 30 }
    })
  })

  it('ignores inherited selection keys in malformed sessions', () => {
    const snapshot = sampleSnapshot()
    snapshot.session.activeId = 'constructor'
    snapshot.session.activeDocumentSessionId = '__proto__'
    expect(buildSessionRestorePlan(snapshot).activeDocumentSessionId).toBeNull()
    expect(buildSessionRestorePlan(snapshot).activeId).toBe('opening')
  })

  it('falls back to first slide when preferred id is missing', () => {
    const plan = buildSessionRestorePlan(
      sampleSnapshot({
        session: {
          activeId: 'song1',
          liveId: 'song1',
          activeSlideId: 'missing',
          liveSlideId: 'also-missing'
        }
      })
    )
    expect(plan.activeSlideId).toBe('s1')
  })

  it('restores previewSource and documentRecovery metadata', () => {
    const previewSource = {
      kind: 'transient' as const,
      sourceId: 'song-1',
      title: 'Song',
      sourceRevision: '100',
      capturedAt: 1
    }
    const documentRecovery = {
      schemaVersion: 1 as const,
      savedAt: 2,
      sessions: [
        {
          sessionId: 'sess-1',
          kind: 'song' as const,
          title: 'Draft',
          isDirty: true
        }
      ]
    }
    const plan = buildSessionRestorePlan(
      sampleSnapshot({
        session: {
          activeId: '',
          liveId: '',
          activeSlideId: '',
          liveSlideId: '',
          previewSource,
          activeDocumentSessionId: 'sess-1'
        },
        documentRecovery
      })
    )
    expect(plan.previewSource).toEqual(previewSource)
    expect(plan.activeDocumentSessionId).toBe('sess-1')
    expect(plan.documentRecovery?.sessions).toHaveLength(1)
  })

  it('handles empty session ids', () => {
    const plan = buildSessionRestorePlan(
      sampleSnapshot({
        items: [],
        slidesByItemId: {},
        session: {
          activeId: '',
          liveId: '',
          activeSlideId: '',
          liveSlideId: ''
        }
      })
    )
    expect(plan.activeId).toBe('')
    expect(plan.previewSlides).toEqual([])
  })
})

describe('formatAutosaveSavedAt', () => {
  it('returns Unknown time for missing values', () => {
    expect(formatAutosaveSavedAt(undefined)).toBe('Unknown time')
  })

  it('formats a timestamp', () => {
    const text = formatAutosaveSavedAt(Date.UTC(2024, 0, 15, 12, 30))
    expect(text).not.toBe('Unknown time')
    expect(text.length).toBeGreaterThan(4)
  })
})

it('restores only Preview even when prior Live is populated and recovery is corrupt', async () => {
  const snapshot = sampleSnapshot({
    documentRecovery: {
      schemaVersion: 1,
      savedAt: 1,
      sessions: [{ kind: 'song', sessionId: '__proto__', isDirty: true, title: 'bad' }]
    }
  })
  const calls = {
    setActiveProject: jest.fn(),
    addRecentProject: jest.fn(),
    clearHistory: jest.fn(),
    replaceAllSlides: jest.fn(),
    setItems: jest.fn(),
    setActiveId: jest.fn(),
    clearTransientPreviewSlides: jest.fn(),
    setActiveSlideId: jest.fn(),
    setPreviewSource: jest.fn(),
    updateSettings: jest.fn(),
    setHasUnsavedChanges: jest.fn(),
    setLiveId: jest.fn(),
    setLiveSlides: jest.fn(),
    setLiveSlideId: jest.fn()
  }
  await applySessionRestore(snapshot, calls)
  expect(calls.setActiveSlideId).toHaveBeenCalledWith('s2')
  expect(calls.setLiveId).not.toHaveBeenCalled()
  expect(calls.setLiveSlides).not.toHaveBeenCalled()
  expect(calls.setLiveSlideId).not.toHaveBeenCalled()
})
