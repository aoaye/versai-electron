import { act } from 'react'
import {
  useServiceFlowStore,
  getSlidesForItem,
  INITIAL_SLIDES_BY_ITEM_ID
} from '../../../src/renderer/src/stores/serviceFlowStore'
import type { ProjectSlide } from '../../../src/shared/types'

beforeEach(() => {
  act(() => {
    useServiceFlowStore.setState({
      items: [],
      activeId: '',
      liveId: '',
      past: [],
      future: [],
      slidesByItemId: { ...INITIAL_SLIDES_BY_ITEM_ID }
    })
  })
})

describe('serviceFlowStore — plan slides helpers (VRS-062)', () => {
  it('seeds demo slides via INITIAL_SLIDES_BY_ITEM_ID', () => {
    expect(getSlidesForItem('song1').length).toBeGreaterThan(0)
    expect(getSlidesForItem('song1')[0].id).toBe('song1-1')
  })

  it('getSlidesForItem returns empty array for unknown ids', () => {
    expect(getSlidesForItem('missing-item')).toEqual([])
  })

  it('setSlidesForItem replaces slides for one item', () => {
    const next: ProjectSlide[] = [{ id: 'n1', text: 'New' }]
    act(() => {
      useServiceFlowStore.getState().setSlidesForItem('song1', next)
    })
    expect(getSlidesForItem('song1')).toEqual(next)
    expect(getSlidesForItem('opening').length).toBeGreaterThan(0)
  })

  it('patchSlidesForItem updates from previous slides', () => {
    act(() => {
      useServiceFlowStore
        .getState()
        .patchSlidesForItem('opening', (prev) => [...prev, { id: 'opening-2', text: 'Amen' }])
    })
    const slides = getSlidesForItem('opening')
    expect(slides).toHaveLength(2)
    expect(slides[1].text).toBe('Amen')
  })

  it('replaceAllSlides swaps the full record', () => {
    act(() => {
      useServiceFlowStore.getState().replaceAllSlides({
        custom: [{ id: 'c1', text: 'Only' }]
      })
    })
    expect(getSlidesForItem('custom')).toEqual([{ id: 'c1', text: 'Only' }])
    expect(getSlidesForItem('song1')).toEqual([])
  })

  it('clearAllSlides empties the map', () => {
    act(() => {
      useServiceFlowStore.getState().clearAllSlides()
    })
    expect(useServiceFlowStore.getState().slidesByItemId).toEqual({})
    expect(getSlidesForItem('opening')).toEqual([])
  })

  it('restores repeated songs, slides, notes and selection without changing Live', () => {
    const store = useServiceFlowStore.getState()
    const first = { id: 'a', title: 'Hymn', type: 'song' as const, librarySongId: 'shared' }
    const repeat = { ...first, id: 'b', notes: 'Chorus twice' }
    const slides = { a: [{ id: 'one', text: 'Verse' }], b: [{ id: 'two', text: 'Chorus' }] }
    store.loadDraft({ items: [first, repeat], slidesByItemId: slides, activeId: 'b' })
    store.setItems([first])
    expect(useServiceFlowStore.getState()).toMatchObject({
      activeId: 'a',
      slidesByItemId: { a: slides.a }
    })
    expect(getSlidesForItem('b')).toEqual([])
    store.setLiveId('on-air')
    store.undo()
    expect(useServiceFlowStore.getState()).toMatchObject({
      items: [first, repeat],
      activeId: 'b',
      liveId: 'on-air'
    })
    expect(getSlidesForItem('b')).toBe(slides.b)
    store.redo()
    expect(getSlidesForItem('b')).toEqual([])
    expect(useServiceFlowStore.getState().liveId).toBe('on-air')
    store.undo()
    store.patchSlidesForItem('b', (prev) => [...prev, { id: 'three', text: 'Amen' }])
    expect(store.canRedo()).toBe(false)
    store.undo()
    expect(getSlidesForItem('b')).toBe(slides.b)
    store.redo()
    expect(getSlidesForItem('b')).toHaveLength(2)
    store.loadDraft({ items: [], slidesByItemId: {}, activeId: '' })
    expect(store.canRedo() || store.canUndo()).toBe(false)
  })

  it('bounds history and shares slide arrays across reorders and note edits', () => {
    const store = useServiceFlowStore.getState()
    const items = Array.from({ length: 1000 }, (_, i) => ({
      id: String(i),
      type: 'song' as const,
      title: 'Song'
    }))
    const slidesByItemId = Object.fromEntries(
      items.map((item) => [item.id, [{ id: item.id, text: 'Verse' }]])
    )
    store.loadDraft({ items, slidesByItemId, activeId: '1' })
    for (let i = 0; i < 110; i++)
      store.setItems([{ ...items[0], notes: String(i) }, ...items.slice(1)])
    store.setItems([...items].reverse())
    store.undo()
    const current = useServiceFlowStore.getState()
    expect(current.items[0].notes).toBe('109')
    expect(current.past.length + current.future.length).toBe(100)
    expect(current.past.every((frame) => frame.slidesByItemId === slidesByItemId)).toBe(true)
  })
})
