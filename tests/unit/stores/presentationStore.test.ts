import { act } from 'react'
import { usePresentationStore } from '../../../src/renderer/src/stores/presentationStore'
import { useOutputStore } from '../../../src/renderer/src/stores/outputStore'
import { ProjectSlide } from '../../../src/shared/types'

const mockSlides: ProjectSlide[] = [
  { id: 'slide-1', text: 'First Slide Text', duration: 3, transition: 'fade' },
  { id: 'slide-2', text: 'Second Slide Text', duration: 2, transition: 'cut' },
  { id: 'slide-3', text: 'Third Slide Text', duration: 0 } // manual
]

beforeEach(() => {
  jest.useFakeTimers()
  act(() => {
    // Reset output store
    useOutputStore.setState({
      outputMode: 'live',
      liveOutputText: '',
      isBlackout: false,
      isLogoOnly: false,
      isClear: false
    })

    // Reset presentation store
    const store = usePresentationStore.getState()
    if (store.autoAdvanceTimeoutId) {
      clearTimeout(store.autoAdvanceTimeoutId)
    }
    usePresentationStore.setState({
      transientPreviewSlides: mockSlides,
      activeSlideId: 'slide-1',
      liveSlides: [],
      liveSlideId: '',
      previewSource: null,
      liveTakenFrom: null,
      autoAdvanceTimeoutId: null
    })
  })
})

afterEach(() => {
  const store = usePresentationStore.getState()
  if (store.autoAdvanceTimeoutId) {
    clearTimeout(store.autoAdvanceTimeoutId)
  }
  jest.useRealTimers()
})

describe('presentationStore — Slide Presentation & Auto-Advance', () => {
  it('sends slides live and correctly initializes auto-advance if slide has duration', () => {
    act(() => {
      usePresentationStore.getState().setPreviewSource({
        kind: 'transient',
        sourceId: 'deck-1',
        title: 'Deck',
        sourceRevision: '1',
        capturedAt: 1
      })
      usePresentationStore.getState().goLive()
    })

    const state = usePresentationStore.getState()
    expect(state.liveSlides).toEqual(mockSlides)
    expect(state.liveSlideId).toBe('slide-1')
    expect(state.liveTakenFrom?.takenFrom?.sourceId).toBe('deck-1')
    expect(useOutputStore.getState().liveOutputText).toBe('First Slide Text')
    expect(state.autoAdvanceTimeoutId).not.toBeNull()
  })

  it('loops back to the first slide when nextSlide is called on the last slide', () => {
    act(() => {
      usePresentationStore.setState({
        liveSlides: mockSlides,
        liveSlideId: 'slide-3'
      })
    })

    act(() => {
      usePresentationStore.getState().nextSlide()
    })

    expect(usePresentationStore.getState().liveSlideId).toBe('slide-1')
    expect(useOutputStore.getState().liveOutputText).toBe('First Slide Text')
  })

  it('loops to the last slide when prevSlide is called on the first slide', () => {
    act(() => {
      usePresentationStore.setState({
        liveSlides: mockSlides,
        liveSlideId: 'slide-1'
      })
    })

    act(() => {
      usePresentationStore.getState().prevSlide()
    })

    expect(usePresentationStore.getState().liveSlideId).toBe('slide-3')
    expect(useOutputStore.getState().liveOutputText).toBe('Third Slide Text')
  })

  it('auto-advances slides automatically based on slide duration', () => {
    act(() => {
      usePresentationStore.getState().goLive() // starts on slide-1 (3s duration)
    })

    expect(usePresentationStore.getState().liveSlideId).toBe('slide-1')

    // Advance 2.9 seconds - should still be slide-1
    act(() => {
      jest.advanceTimersByTime(2900)
    })
    expect(usePresentationStore.getState().liveSlideId).toBe('slide-1')

    // Advance to 3 seconds - should advance to slide-2 (2s duration)
    act(() => {
      jest.advanceTimersByTime(100)
    })
    expect(usePresentationStore.getState().liveSlideId).toBe('slide-2')

    // Advance to 5 seconds - should advance to slide-3 (0s duration - manual)
    act(() => {
      jest.advanceTimersByTime(2000)
    })
    expect(usePresentationStore.getState().liveSlideId).toBe('slide-3')
    expect(usePresentationStore.getState().autoAdvanceTimeoutId).toBeNull()
  })

  it('cancels auto-advance when output mode is set to blackout and resumes when set back to live', () => {
    act(() => {
      usePresentationStore.getState().goLive() // starts on slide-1
    })

    expect(usePresentationStore.getState().autoAdvanceTimeoutId).not.toBeNull()

    // Activate blackout
    act(() => {
      useOutputStore.getState().setBlackout(true)
    })

    // Timeout should be cleared
    expect(usePresentationStore.getState().autoAdvanceTimeoutId).toBeNull()

    // Advance time - should not have changed slides
    act(() => {
      jest.advanceTimersByTime(4000)
    })
    expect(usePresentationStore.getState().liveSlideId).toBe('slide-1')

    // Turn off blackout (return to live)
    act(() => {
      useOutputStore.getState().setBlackout(false)
    })

    // Timeout should be rescheduled
    expect(usePresentationStore.getState().autoAdvanceTimeoutId).not.toBeNull()

    // Advance time - should advance now
    act(() => {
      jest.advanceTimersByTime(3000)
    })
    expect(usePresentationStore.getState().liveSlideId).toBe('slide-2')
  })

  it('does not loop when loop is set to false and nextSlide is called on the last slide, and clears auto-advance timers', () => {
    act(() => {
      usePresentationStore.setState({
        liveSlides: mockSlides,
        liveSlideId: 'slide-3',
        loop: false
      })
    })

    // Start a dummy auto-advance timer to make sure it gets cleared
    act(() => {
      usePresentationStore.setState({
        autoAdvanceTimeoutId: setTimeout(() => {}, 1000)
      })
    })

    expect(usePresentationStore.getState().autoAdvanceTimeoutId).not.toBeNull()

    act(() => {
      usePresentationStore.getState().nextSlide()
    })

    expect(usePresentationStore.getState().liveSlideId).toBe('slide-3')
    expect(usePresentationStore.getState().autoAdvanceTimeoutId).toBeNull()
  })

  it('does not loop when loop is set to false and prevSlide is called on the first slide', () => {
    act(() => {
      usePresentationStore.setState({
        liveSlides: mockSlides,
        liveSlideId: 'slide-1',
        loop: false
      })
    })

    act(() => {
      usePresentationStore.getState().prevSlide()
    })

    expect(usePresentationStore.getState().liveSlideId).toBe('slide-1')
  })

  it('navigates preview slides using nextPreviewSlide and prevPreviewSlide', () => {
    act(() => {
      usePresentationStore.setState({
        transientPreviewSlides: mockSlides,
        activeSlideId: 'slide-1'
      })
    })

    act(() => {
      usePresentationStore.getState().nextPreviewSlide()
    })
    expect(usePresentationStore.getState().activeSlideId).toBe('slide-2')

    act(() => {
      usePresentationStore.getState().nextPreviewSlide()
    })
    expect(usePresentationStore.getState().activeSlideId).toBe('slide-3')

    // At end, stays on last preview slide
    act(() => {
      usePresentationStore.getState().nextPreviewSlide()
    })
    expect(usePresentationStore.getState().activeSlideId).toBe('slide-3')

    act(() => {
      usePresentationStore.getState().prevPreviewSlide()
    })
    expect(usePresentationStore.getState().activeSlideId).toBe('slide-2')
  })

  it('keeps preview synchronized with live on nextSlide/prevSlide and decouples on manual click (CLN-18)', () => {
    act(() => {
      usePresentationStore.setState({
        transientPreviewSlides: mockSlides,
        activeSlideId: 'slide-1',
        liveSlides: mockSlides,
        liveSlideId: 'slide-1',
        previewLockedToLive: true,
        loop: true
      })
    })
    // Manual single-click decouples Preview from Live without changing Live
    act(() => {
      usePresentationStore.getState().setActiveSlideId('slide-3')
    })
    expect(usePresentationStore.getState().activeSlideId).toBe('slide-3')
    expect(usePresentationStore.getState().liveSlideId).toBe('slide-1')
    expect(usePresentationStore.getState().previewLockedToLive).toBe(false)

    // Arrow-key step advances Live and re-locks Preview to the stepped Live slide
    act(() => {
      usePresentationStore.getState().nextSlide()
    })
    expect(usePresentationStore.getState().liveSlideId).toBe('slide-2')
    expect(usePresentationStore.getState().activeSlideId).toBe('slide-2')
    expect(usePresentationStore.getState().previewLockedToLive).toBe(true)
  })

  it('handles an empty deck without throwing', () => {
    act(() => {
      usePresentationStore.setState({
        transientPreviewSlides: [],
        activeSlideId: '',
        liveSlides: [],
        liveSlideId: ''
      })
    })
    expect(() => {
      act(() => {
        usePresentationStore.getState().nextSlide()
        usePresentationStore.getState().prevSlide()
        usePresentationStore.getState().nextPreviewSlide()
        usePresentationStore.getState().prevPreviewSlide()
      })
    }).not.toThrow()
    expect(usePresentationStore.getState().liveSlideId).toBe('')
    expect(usePresentationStore.getState().activeSlideId).toBe('')
  })

  it('stays on the only slide of a single-slide deck', () => {
    const single = [{ id: 'only', text: 'Only', duration: 0 }]
    act(() => {
      usePresentationStore.setState({
        transientPreviewSlides: single,
        activeSlideId: 'only',
        liveSlides: single,
        liveSlideId: 'only',
        loop: true
      })
    })
    act(() => {
      usePresentationStore.getState().nextSlide()
      usePresentationStore.getState().nextPreviewSlide()
    })
    expect(usePresentationStore.getState().liveSlideId).toBe('only')
    expect(usePresentationStore.getState().activeSlideId).toBe('only')
  })

  it('suppresses auto-advance and live nextSlide/prevSlide while output is frozen (CLN-22)', () => {
    act(() => {
      usePresentationStore.getState().goLive()
    })
    expect(usePresentationStore.getState().autoAdvanceTimeoutId).not.toBeNull()

    act(() => {
      useOutputStore.getState().setFrozen(true, {
        liveSlides: mockSlides,
        liveSlideId: 'slide-1',
        liveOutputText: 'First Slide Text',
        liveBackgroundMedia: '',
        liveId: ''
      } as unknown as ReturnType<typeof useOutputStore.getState>['frozenSnapshot'])
    })
    expect(usePresentationStore.getState().autoAdvanceTimeoutId).toBeNull()

    act(() => {
      usePresentationStore.getState().nextSlide()
      usePresentationStore.getState().prevSlide()
    })
    expect(usePresentationStore.getState().liveSlideId).toBe('slide-1')

    act(() => {
      useOutputStore.getState().setFrozen(false, null)
    })
    expect(usePresentationStore.getState().autoAdvanceTimeoutId).not.toBeNull()
  })
})
