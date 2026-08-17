import { act } from 'react'
import { usePresentationStore } from '../../../src/renderer/src/stores/presentationStore'
import { useOutputStore } from '../../../src/renderer/src/stores/outputStore'
import { useServiceFlowStore } from '../../../src/renderer/src/stores/serviceFlowStore'
import { useMediaStore } from '../../../src/renderer/src/stores/mediaStore'
import {
  applyAgendaItemLive,
  applyAgendaMediaLive,
  applyDoubleClickSlideLive,
  applyGeneratedSlidesLive,
  applyMediaBackgroundOnly,
  applyMediaHotTake
} from '../../../src/renderer/src/live/goLiveSequences'

const slides = [
  { id: 's1', text: 'First' },
  { id: 's2', text: 'Second' }
]

beforeEach(() => {
  act(() => {
    usePresentationStore.setState({
      slides: [],
      activeSlideId: '',
      liveSlides: [],
      liveSlideId: '',
      autoAdvanceTimeoutId: null
    })
    useOutputStore.setState({
      liveOutputText: '',
      isBlackout: false,
      isLogoOnly: false,
      isClear: false,
      outputMode: 'live'
    })
    useServiceFlowStore.setState({ liveId: '', activeId: '' })
    useMediaStore.setState({
      previewBackgroundMedia: '',
      liveBackgroundMedia: ''
    })
  })
})

describe('go-live sequences (current divergent behaviour)', () => {
  it('applyDoubleClickSlideLive takes the clicked slide, not preview activeSlideId', () => {
    act(() => {
      usePresentationStore.setState({ activeSlideId: 's1' })
      applyDoubleClickSlideLive(slides, 's2', 'item-1')
    })
    expect(usePresentationStore.getState().liveSlides).toEqual(slides)
    expect(usePresentationStore.getState().liveSlideId).toBe('s2')
    expect(useOutputStore.getState().liveOutputText).toBe('Second')
    expect(useServiceFlowStore.getState().liveId).toBe('item-1')
  })

  it('applyDoubleClickSlideLive no-ops when the clicked id is missing', () => {
    act(() => {
      applyDoubleClickSlideLive(slides, 'missing', 'item-1')
    })
    expect(usePresentationStore.getState().liveSlideId).toBe('')
    expect(useOutputStore.getState().liveOutputText).toBe('')
  })

  it('applyAgendaItemLive writes empty live text when there are no slides', () => {
    act(() => {
      applyAgendaItemLive([], 'item-empty', false)
    })
    expect(usePresentationStore.getState().liveSlides).toEqual([])
    expect(usePresentationStore.getState().liveSlideId).toBe('')
    expect(useOutputStore.getState().liveOutputText).toBe('')
    expect(useServiceFlowStore.getState().liveId).toBe('item-empty')
    expect(useMediaStore.getState().liveBackgroundMedia).toBe('')
  })

  it('applyAgendaItemLive promotes preview background only when asked', () => {
    act(() => {
      useMediaStore.setState({ previewBackgroundMedia: '/media/loop.mp4' })
      applyAgendaItemLive(slides, 'item-1', true)
    })
    expect(usePresentationStore.getState().liveSlideId).toBe('s1')
    expect(useOutputStore.getState().liveOutputText).toBe('First')
    expect(useMediaStore.getState().liveBackgroundMedia).toBe('/media/loop.mp4')
  })

  it('applyGeneratedSlidesLive sets liveId only when an agenda item is already active', () => {
    act(() => {
      applyGeneratedSlidesLive(slides)
    })
    expect(useServiceFlowStore.getState().liveId).toBe('')

    act(() => {
      useServiceFlowStore.setState({ activeId: 'active-1' })
      applyGeneratedSlidesLive(slides)
    })
    expect(useServiceFlowStore.getState().liveId).toBe('active-1')
    expect(usePresentationStore.getState().liveSlideId).toBe('s1')
    expect(useOutputStore.getState().liveOutputText).toBe('First')
  })

  it('applyMediaHotTake promotes preview background and does not set slides', () => {
    act(() => {
      applyMediaHotTake('/media/clip.mp4')
    })
    expect(useMediaStore.getState().previewBackgroundMedia).toBe('/media/clip.mp4')
    expect(useMediaStore.getState().liveBackgroundMedia).toBe('/media/clip.mp4')
    expect(usePresentationStore.getState().liveSlides).toEqual([])
    expect(useServiceFlowStore.getState().liveId).toBe('')
  })

  it('applyMediaBackgroundOnly sets live background without promoting preview', () => {
    act(() => {
      useMediaStore.setState({ previewBackgroundMedia: '/preview.mp4' })
      applyMediaBackgroundOnly('/live-only.mp4')
    })
    expect(useMediaStore.getState().liveBackgroundMedia).toBe('/live-only.mp4')
    expect(useMediaStore.getState().previewBackgroundMedia).toBe('/preview.mp4')
    expect(usePresentationStore.getState().liveSlides).toEqual([])
  })

  it('applyAgendaMediaLive promotes preview, sets liveId, and leaves live slides', () => {
    act(() => {
      usePresentationStore.setState({ liveSlides: slides, liveSlideId: 's1' })
      useOutputStore.setState({ liveOutputText: 'First' })
      applyAgendaMediaLive('/agenda-media.mp4', 'media-item-1')
    })
    expect(useMediaStore.getState().previewBackgroundMedia).toBe('/agenda-media.mp4')
    expect(useMediaStore.getState().liveBackgroundMedia).toBe('/agenda-media.mp4')
    expect(useServiceFlowStore.getState().liveId).toBe('media-item-1')
    expect(usePresentationStore.getState().liveSlides).toEqual(slides)
    expect(usePresentationStore.getState().liveSlideId).toBe('s1')
    expect(useOutputStore.getState().liveOutputText).toBe('First')
  })

  it('canonical goLive uses preview activeSlideId (delegating callers)', () => {
    act(() => {
      usePresentationStore.setState({
        transientPreviewSlides: slides,
        activeSlideId: 's1',
        liveSlides: [],
        liveSlideId: ''
      })
      usePresentationStore.getState().goLive()
    })
    expect(usePresentationStore.getState().liveSlideId).toBe('s1')
    expect(useOutputStore.getState().liveOutputText).toBe('First')
  })
})
