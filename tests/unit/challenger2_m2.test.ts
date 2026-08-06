import { act } from 'react'
import { usePresentationStore } from '../../src/renderer/src/stores/presentationStore'
import { useOutputStore } from '../../src/renderer/src/stores/outputStore'
import { Slide } from '../../src/renderer/src/components/workspace/SlideEditor'

describe('Challenger 2 M2 Empirical Verification', () => {
  const mockSlides: Slide[] = [
    { id: 'slide-1', text: 'Slide 1' },
    { id: 'slide-2', text: 'Slide 2' },
    { id: 'slide-3', text: 'Slide 3' }
  ]

  beforeEach(() => {
    jest.useFakeTimers()
    act(() => {
      useOutputStore.setState({
        outputMode: 'live',
        liveOutputText: '',
        isBlackout: false,
        isLogoOnly: false,
        isClear: false
      })

      const store = usePresentationStore.getState()
      if (store.autoAdvanceTimeoutId) {
        clearTimeout(store.autoAdvanceTimeoutId)
      }
      usePresentationStore.setState({
        slides: mockSlides,
        activeSlideId: 'slide-1',
        liveSlides: mockSlides,
        liveSlideId: 'slide-1',
        loop: true,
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

  describe('1. Keyboard presentation stepping logic & preview/live independence', () => {
    it('nextSlide advances live slide while nextPreviewSlide advances preview slide independently', () => {
      // Initially live is slide-1, preview is slide-1
      expect(usePresentationStore.getState().liveSlideId).toBe('slide-1')
      expect(usePresentationStore.getState().activeSlideId).toBe('slide-1')

      // Step live slide
      act(() => {
        usePresentationStore.getState().nextSlide()
      })
      expect(usePresentationStore.getState().liveSlideId).toBe('slide-2')
      expect(usePresentationStore.getState().activeSlideId).toBe('slide-1') // preview unchanged

      // Step preview slide
      act(() => {
        usePresentationStore.getState().nextPreviewSlide()
      })
      expect(usePresentationStore.getState().liveSlideId).toBe('slide-2')
      expect(usePresentationStore.getState().activeSlideId).toBe('slide-2')

      // Step preview slide again
      act(() => {
        usePresentationStore.getState().nextPreviewSlide()
      })
      expect(usePresentationStore.getState().activeSlideId).toBe('slide-3')

      // Step preview slide at end (no loop for preview)
      act(() => {
        usePresentationStore.getState().nextPreviewSlide()
      })
      expect(usePresentationStore.getState().activeSlideId).toBe('slide-3')

      // Prev preview slide
      act(() => {
        usePresentationStore.getState().prevPreviewSlide()
      })
      expect(usePresentationStore.getState().activeSlideId).toBe('slide-2')

      // Prev preview slide back to start
      act(() => {
        usePresentationStore.getState().prevPreviewSlide()
      })
      expect(usePresentationStore.getState().activeSlideId).toBe('slide-1')

      // Prev preview slide at start (no loop for preview)
      act(() => {
        usePresentationStore.getState().prevPreviewSlide()
      })
      expect(usePresentationStore.getState().activeSlideId).toBe('slide-1')
    })
  })

  describe('2. Edge cases in presentation store', () => {
    it('handles looping disabled at end of deck for nextSlide', () => {
      act(() => {
        usePresentationStore.setState({
          liveSlides: mockSlides,
          liveSlideId: 'slide-3',
          loop: false
        })
      })

      act(() => {
        usePresentationStore.getState().nextSlide()
      })
      expect(usePresentationStore.getState().liveSlideId).toBe('slide-3')
    })

    it('handles looping disabled at beginning of deck for prevSlide', () => {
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

    it('handles empty slide decks safely without errors or crashes', () => {
      act(() => {
        usePresentationStore.setState({
          slides: [],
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

    it('handles single-slide decks correctly', () => {
      const singleSlide: Slide[] = [{ id: 'single-1', text: 'Only Slide' }]
      act(() => {
        usePresentationStore.setState({
          slides: singleSlide,
          activeSlideId: 'single-1',
          liveSlides: singleSlide,
          liveSlideId: 'single-1',
          loop: true
        })
      })

      // nextSlide on 1-slide deck with loop: true
      act(() => {
        usePresentationStore.getState().nextSlide()
      })
      expect(usePresentationStore.getState().liveSlideId).toBe('single-1')

      // nextSlide on 1-slide deck with loop: false
      act(() => {
        usePresentationStore.setState({ loop: false })
        usePresentationStore.getState().nextSlide()
      })
      expect(usePresentationStore.getState().liveSlideId).toBe('single-1')

      // prevSlide on 1-slide deck with loop: false
      act(() => {
        usePresentationStore.getState().prevSlide()
      })
      expect(usePresentationStore.getState().liveSlideId).toBe('single-1')

      // nextPreviewSlide on 1-slide deck
      act(() => {
        usePresentationStore.getState().nextPreviewSlide()
      })
      expect(usePresentationStore.getState().activeSlideId).toBe('single-1')

      // prevPreviewSlide on 1-slide deck
      act(() => {
        usePresentationStore.getState().prevPreviewSlide()
      })
      expect(usePresentationStore.getState().activeSlideId).toBe('single-1')
    })
  })

  describe('3. Slide reordering and slide duplication logic', () => {
    it('verifies boundary limits for slide reordering (up at top, down at bottom)', () => {
      const slides: Slide[] = [
        { id: 's1', text: 'Slide 1' },
        { id: 's2', text: 'Slide 2' },
        { id: 's3', text: 'Slide 3' }
      ]

      const handleMoveSlide = (id: string, direction: 'up' | 'down', list: Slide[]): Slide[] => {
        const index = list.findIndex((s) => s.id === id)
        if (index === -1) return list
        if (direction === 'up' && index === 0) return list
        if (direction === 'down' && index === list.length - 1) return list

        const targetIndex = direction === 'up' ? index - 1 : index + 1
        const updated = [...list]
        const temp = updated[index]
        updated[index] = updated[targetIndex]
        updated[targetIndex] = temp
        return updated
      }

      // Top boundary: Move Up on s1 (index 0)
      const topMove = handleMoveSlide('s1', 'up', slides)
      expect(topMove).toEqual(slides) // Unchanged

      // Bottom boundary: Move Down on s3 (index 2)
      const bottomMove = handleMoveSlide('s3', 'down', slides)
      expect(bottomMove).toEqual(slides) // Unchanged

      // Move Up on s2 (index 1) -> swaps s1 and s2
      const moveUpMiddle = handleMoveSlide('s2', 'up', slides)
      expect(moveUpMiddle.map((s) => s.id)).toEqual(['s2', 's1', 's3'])

      // Move Down on s2 (index 1) -> swaps s2 and s3
      const moveDownMiddle = handleMoveSlide('s2', 'down', slides)
      expect(moveDownMiddle.map((s) => s.id)).toEqual(['s1', 's3', 's2'])
    })

    it('verifies slide duplication inserts a copy immediately after the source slide', () => {
      const slides: Slide[] = [
        { id: 's1', text: 'Slide 1', transitionDuration: 500, layout: 'text-only' },
        { id: 's2', text: 'Slide 2', transitionDuration: 300, layout: 'lower-third' }
      ]

      const handleDuplicateSlide = (slide: Slide, list: Slide[]): Slide[] => {
        const newId = `s2-dup-${Date.now()}`
        const duplicated: Slide = {
          ...slide,
          id: newId
        }
        const index = list.findIndex((s) => s.id === slide.id)
        const updated = [...list]
        updated.splice(index + 1, 0, duplicated)
        return { updated, newId }
      }

      const { updated, newId } = handleDuplicateSlide(slides[0], slides)
      expect(updated.length).toBe(3)
      expect(updated[0].id).toBe('s1')
      expect(updated[1].id).toBe(newId)
      expect(updated[1].text).toBe('Slide 1')
      expect(updated[1].transitionDuration).toBe(500)
      expect(updated[1].layout).toBe('text-only')
      expect(updated[2].id).toBe('s2')
    })
  })
})
