import {
  isPreviewSourceStale,
  previewLibrarySlideDeck
} from '../../src/renderer/src/documents/documentPresentationBridge'
import { createTransientPreviewSource } from '../../src/shared/presentationSource'
import { usePresentationStore } from '../../src/renderer/src/stores/presentationStore'
import { useServiceFlowStore } from '../../src/renderer/src/stores/serviceFlowStore'
import type { ProjectSlide, SlideInfo } from '../../src/shared/types'

const mockLiveSlides: ProjectSlide[] = [
  { id: 'live-1', text: 'On Live' },
  { id: 'live-2', text: 'Still Live' }
]

describe('documentPresentationBridge', () => {
  beforeEach(() => {
    usePresentationStore.setState({
      transientPreviewSlides: [],
      activeSlideId: '',
      previewSource: null,
      liveSlides: mockLiveSlides,
      liveSlideId: 'live-1',
      loop: true
    })
    useServiceFlowStore.setState({ activeId: 'agenda-item' })
  })

  it('detects stale preview sources by revision mismatch', () => {
    const source = createTransientPreviewSource('deck-1', 'Deck', '100')
    expect(isPreviewSourceStale(source, '100')).toBe(false)
    expect(isPreviewSourceStale(source, '200')).toBe(true)
    expect(isPreviewSourceStale(source, null)).toBe(true)
  })

  it('sets preview source when previewing a library slide deck', () => {
    const deck: SlideInfo = {
      id: 'deck-1',
      title: 'Announcements',
      content: JSON.stringify({
        slides: [{ id: 's1', text: 'Welcome' }],
        loop: false
      }),
      createdAt: new Date('2024-01-01'),
      updatedAt: new Date('2024-01-01')
    }
    previewLibrarySlideDeck(deck)
    const state = usePresentationStore.getState()
    expect(state.transientPreviewSlides).toHaveLength(1)
    expect(state.previewSource?.kind).toBe('transient')
    expect(state.previewSource?.sourceId).toBe('deck-1')
    expect(state.loop).toBe(false)
    expect(useServiceFlowStore.getState().activeId).toBe('')
  })

  it('does not mutate Live when previewing a library deck', () => {
    const deck: SlideInfo = {
      id: 'deck-2',
      title: 'Other Deck',
      content: JSON.stringify({ slides: [{ id: 'p1', text: 'Preview only' }], loop: true }),
      createdAt: new Date('2024-01-01'),
      updatedAt: new Date('2024-01-01')
    }
    previewLibrarySlideDeck(deck)
    expect(usePresentationStore.getState().liveSlideId).toBe('live-1')
    expect(usePresentationStore.getState().liveSlides).toEqual(mockLiveSlides)
  })
})
