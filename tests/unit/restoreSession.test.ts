import type { AutosaveSnapshot } from '../../src/shared/types'
import {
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
    expect(plan.liveId).toBe('opening')
    expect(plan.previewSlides.map((s) => s.id)).toEqual(['s1', 's2'])
    expect(plan.activeSlideId).toBe('s2')
    expect(plan.liveSlides.map((s) => s.id)).toEqual(['o1'])
    expect(plan.liveSlideId).toBe('o1')
    expect(plan.liveOutputText).toBe('Welcome')
    expect(plan.selectedTab).toBe('library')
    expect(plan.panelStates).toEqual({
      left: { collapsed: true, sizePct: 22 },
      right: { collapsed: false, sizePct: 28 },
      bottom: { collapsed: true, sizePct: 34 }
    })
    expect(plan.hasUnsavedChanges).toBe(true)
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
    expect(plan.liveSlideId).toBe('s1')
    expect(plan.liveOutputText).toBe('Verse 1')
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
    expect(plan.liveSlides).toEqual([])
    expect(plan.liveOutputText).toBe('')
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
