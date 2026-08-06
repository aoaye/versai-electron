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

  it('does not push slides into undo history when items change', () => {
    act(() => {
      useServiceFlowStore.getState().setSlidesForItem('x', [{ id: 'x1', text: 'Keep' }])
      useServiceFlowStore.getState().setItems([{ id: 'x', title: 'X', type: 'song' }])
      useServiceFlowStore.getState().undo()
    })
    expect(getSlidesForItem('x')).toEqual([{ id: 'x1', text: 'Keep' }])
  })
})
