import { act } from 'react'
import {
  captureAgendaGuard,
  commitAgendaPlan
} from '../../../src/renderer/src/agenda/commitAgendaPlan'
import {
  buildBlankAgendaItem,
  buildScriptureAgendaItem
} from '../../../src/renderer/src/agenda/addToAgendaBuilders'
import {
  getSlidesForItem,
  INITIAL_SLIDES_BY_ITEM_ID,
  useServiceFlowStore
} from '../../../src/renderer/src/stores/serviceFlowStore'
import type { ProjectItem } from '../../../src/shared/types'

const existing: ProjectItem[] = [
  { id: 'a', title: 'A', type: 'song' },
  { id: 'b', title: 'B', type: 'song' }
]

beforeEach(() => {
  act(() => {
    useServiceFlowStore.setState({
      items: existing,
      activeId: 'a',
      liveId: '',
      past: [],
      future: [],
      slidesByItemId: { ...INITIAL_SLIDES_BY_ITEM_ID }
    })
  })
})

describe('commitAgendaPlan', () => {
  it('always-select inserts after active and selects the new item', () => {
    const selected: string[] = []
    const dirty: boolean[] = []
    const plan = buildScriptureAgendaItem({
      now: 100,
      title: 'John 3:16 (KJV)',
      slides: [{ id: 'scripture-1', text: 'For God' }]
    })

    act(() => {
      commitAgendaPlan(plan, {
        isCurrent: captureAgendaGuard(),
        markDirty: () => dirty.push(true),
        selectItem: (id) => selected.push(id)
      })
    })

    expect(useServiceFlowStore.getState().items.map((i) => i.id)).toEqual([
      'a',
      'scripture-100',
      'b'
    ])
    expect(getSlidesForItem('scripture-100')).toEqual([{ id: 'scripture-1', text: 'For God' }])
    expect(selected).toEqual(['scripture-100'])
    expect(dirty).toEqual([true])
    const flow = useServiceFlowStore.getState()
    expect(flow.past).toHaveLength(1)
    flow.undo()
    expect(getSlidesForItem('scripture-100')).toEqual([])
    expect(useServiceFlowStore.getState().activeId).toBe('a')
    flow.redo()
    expect(getSlidesForItem('scripture-100')).toEqual(plan.slides)
    expect(useServiceFlowStore.getState().activeId).toBe('scripture-100')
  })

  it('if-empty does not select when the agenda already has items', () => {
    const selected: string[] = []
    const plan = buildBlankAgendaItem({ now: 5, type: 'song', count: 3 })

    act(() => {
      commitAgendaPlan(plan, {
        isCurrent: captureAgendaGuard(),
        markDirty: () => undefined,
        selectItem: (id) => selected.push(id)
      })
    })

    expect(useServiceFlowStore.getState().items.map((i) => i.id)).toEqual(['a', 'b', 'song-5'])
    expect(selected).toEqual([])
  })

  it('if-empty selects when the agenda is empty', () => {
    const selected: string[] = []
    useServiceFlowStore.setState({ items: [], activeId: '' })
    const plan = buildBlankAgendaItem({ now: 5, type: 'song', count: 1 })

    act(() => {
      commitAgendaPlan(plan, {
        isCurrent: captureAgendaGuard(),
        markDirty: () => undefined,
        selectItem: (id) => selected.push(id)
      })
    })

    expect(useServiceFlowStore.getState().items.map((i) => i.id)).toEqual(['song-5'])
    expect(selected).toEqual(['song-5'])
  })
})

it.each([false, true])('adds a card without selecting it (empty=%s)', (empty) => {
  const items = empty ? [] : existing
  const activeId = empty ? '' : 'a'
  useServiceFlowStore.setState({ items, activeId })
  const selectItem = jest.fn()
  const plan = buildScriptureAgendaItem({ now: 33, title: 'John', slides: [], select: 'never' })
  commitAgendaPlan(plan, { isCurrent: captureAgendaGuard(), markDirty: jest.fn(), selectItem })
  expect(useServiceFlowStore.getState().items).toContain(plan.item)
  expect(useServiceFlowStore.getState().activeId).toBe(activeId)
  expect(selectItem).not.toHaveBeenCalled()
})

it('keeps pending suggestion actions valid across independent inserts but not plan replacements', () => {
  const epoch = useServiceFlowStore.getState().planEpoch
  const pending = (): boolean => useServiceFlowStore.getState().planEpoch === epoch
  for (const now of [42, 43]) {
    expect(pending()).toBe(true)
    commitAgendaPlan(
      buildScriptureAgendaItem({ now, title: 'Reference ' + now, slides: [], select: 'never' }),
      { isCurrent: captureAgendaGuard(), markDirty: jest.fn(), selectItem: jest.fn() }
    )
  }
  expect(pending()).toBe(true)
  expect(useServiceFlowStore.getState().items).toHaveLength(existing.length + 2)
  useServiceFlowStore.getState().loadDraft({ items: [], slidesByItemId: {}, activeId: '' })
  expect(pending()).toBe(false)
})

it('rejects completions captured before undo even after redo restores the same rows', () => {
  const flow = useServiceFlowStore.getState()
  flow.setItems([...existing].reverse())
  const deps = { isCurrent: captureAgendaGuard(), markDirty: jest.fn(), selectItem: jest.fn() }
  flow.undo()
  useServiceFlowStore.getState().redo()
  const plan = buildBlankAgendaItem({ now: 4, type: 'presentation', count: 3 })
  expect(commitAgendaPlan(plan, deps)).toBe(false)
  expect(useServiceFlowStore.getState().items).toEqual([...existing].reverse())
  expect(deps.markDirty).not.toHaveBeenCalled()
  expect(deps.selectItem).not.toHaveBeenCalled()
})
