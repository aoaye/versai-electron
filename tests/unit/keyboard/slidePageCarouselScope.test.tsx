import React, { act } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { KeyboardScopeProvider } from '../../../src/renderer/src/keyboard/KeyboardScopeProvider'
import { useGlobalKeyboardShortcuts } from '../../../src/renderer/src/hooks/useGlobalKeyboardShortcuts'
import type { GlobalKeyboardShortcutDeps } from '../../../src/renderer/src/hooks/useGlobalKeyboardShortcuts'
import { usePresentationStore } from '../../../src/renderer/src/stores/presentationStore'
import { useOutputStore } from '../../../src/renderer/src/stores/outputStore'
import { useServiceFlowStore } from '../../../src/renderer/src/stores/serviceFlowStore'
import { SlidePageCarousel } from '../../../src/renderer/src/components/workspace/SlidePageCarousel'
import type { ProjectItem, ProjectSlide } from '../../../src/shared/types'

function fivePageFixture(): ProjectSlide[] {
  return Array.from({ length: 5 }, (_, pageIndex) => ({
    id: `passage:p${pageIndex}`,
    text: `Page ${pageIndex + 1}`,
    pageIndex,
    pageCount: 5,
    sourceSlideId: 'passage'
  }))
}

function ShortcutHarness({
  slides,
  children
}: {
  slides: ProjectSlide[]
  children: React.ReactNode
}): React.ReactElement {
  const deps: GlobalKeyboardShortcutDeps = {
    undo: jest.fn(),
    redo: jest.fn(),
    nextSlide: () => usePresentationStore.getState().nextSlide(),
    prevSlide: () => usePresentationStore.getState().prevSlide(),
    isBlackout: false,
    isLogoOnly: false,
    isClear: false,
    setBlackout: jest.fn(),
    setLogoOnly: jest.fn(),
    setClear: jest.fn(),
    setOutputMode: jest.fn(),
    shortcuts: undefined,
    isSearchFocused: false,
    searchQuery: '',
    searchInputRef: { current: null },
    setIsSearchFocused: jest.fn(),
    setSearchQuery: jest.fn(),
    setHasUnsavedChanges: jest.fn(),
    toast: jest.fn(),
    handleSavePlan: jest.fn(),
    presentPreview: jest.fn(),
    nextPreviewSlide: () => usePresentationStore.getState().nextPreviewSlide(),
    prevPreviewSlide: () => usePresentationStore.getState().prevPreviewSlide(),
    slides,
    setActiveSlideId: (id) => usePresentationStore.getState().setActiveSlideId(id)
  }
  useGlobalKeyboardShortcuts(deps)
  return <>{children}</>
}

function CarouselUnderTest({ slides }: { slides: ProjectSlide[] }): React.ReactElement {
  const activeSlideId = usePresentationStore((s) => s.activeSlideId)
  return (
    <ShortcutHarness slides={slides}>
      <SlidePageCarousel
        slides={slides}
        activeSlideId={activeSlideId}
        onSelectPage={(id) => usePresentationStore.getState().setActiveSlideId(id)}
      />
      <button type="button" data-testid="outside-focus">
        outside
      </button>
    </ShortcutHarness>
  )
}

describe('slide-page-carousel keyboard scope', () => {
  const pages = fivePageFixture()
  const agendaItem: ProjectItem = {
    id: 'item-passage',
    title: 'John 1:1–5',
    type: 'scripture'
  }

  beforeEach(() => {
    act(() => {
      useOutputStore.setState({
        outputMode: 'live',
        liveOutputText: pages[0]!.text,
        isBlackout: false,
        isLogoOnly: false,
        isClear: false
      })
      usePresentationStore.setState({
        transientPreviewSlides: pages,
        activeSlideId: 'passage:p0',
        liveSlides: pages,
        liveSlideId: 'passage:p0',
        autoAdvanceTimeoutId: null
      })
      useServiceFlowStore.setState({
        items: [agendaItem],
        activeId: agendaItem.id,
        liveId: agendaItem.id,
        past: [],
        future: [],
        slidesByItemId: { [agendaItem.id]: pages }
      })
    })
  })

  it('focused arrows change preview page while liveSlideId stays put', () => {
    render(
      <KeyboardScopeProvider>
        <CarouselUnderTest slides={pages} />
      </KeyboardScopeProvider>
    )

    const carousel = screen.getByTestId('slide-page-carousel')
    carousel.focus()
    expect(screen.getByTestId('slide-page-carousel-indicator')).toHaveTextContent('1 of 5')

    fireEvent.keyDown(window, { key: 'ArrowRight', bubbles: true })
    expect(usePresentationStore.getState().activeSlideId).toBe('passage:p1')
    expect(usePresentationStore.getState().liveSlideId).toBe('passage:p0')
    expect(screen.getByTestId('slide-page-carousel-indicator')).toHaveTextContent('2 of 5')

    fireEvent.keyDown(window, { key: 'ArrowRight', bubbles: true })
    expect(usePresentationStore.getState().activeSlideId).toBe('passage:p2')
    expect(usePresentationStore.getState().liveSlideId).toBe('passage:p0')
  })

  it('unfocused arrows still move live output', () => {
    render(
      <KeyboardScopeProvider>
        <CarouselUnderTest slides={pages} />
      </KeyboardScopeProvider>
    )

    screen.getByTestId('outside-focus').focus()
    fireEvent.keyDown(window, { key: 'ArrowRight', bubbles: true })

    expect(usePresentationStore.getState().liveSlideId).toBe('passage:p1')
    expect(usePresentationStore.getState().activeSlideId).toBe('passage:p0')
  })

  it('Escape blurs the carousel so subsequent arrows move live', () => {
    render(
      <KeyboardScopeProvider>
        <CarouselUnderTest slides={pages} />
      </KeyboardScopeProvider>
    )

    const carousel = screen.getByTestId('slide-page-carousel')
    carousel.focus()
    fireEvent.keyDown(window, { key: 'Escape', bubbles: true })
    expect(document.activeElement).not.toBe(carousel)

    fireEvent.keyDown(window, { key: 'ArrowRight', bubbles: true })
    expect(usePresentationStore.getState().liveSlideId).toBe('passage:p1')
    expect(usePresentationStore.getState().activeSlideId).toBe('passage:p0')
  })

  it('keeps one agenda row and five page ids while paging; indicator reads persisted metadata', () => {
    render(
      <KeyboardScopeProvider>
        <CarouselUnderTest slides={pages} />
      </KeyboardScopeProvider>
    )

    const carousel = screen.getByTestId('slide-page-carousel')
    carousel.focus()

    fireEvent.keyDown(window, { key: 'ArrowRight', bubbles: true })
    fireEvent.keyDown(window, { key: 'ArrowRight', bubbles: true })

    const flow = useServiceFlowStore.getState()
    expect(flow.items).toHaveLength(1)
    expect(flow.activeId).toBe(agendaItem.id)
    expect(flow.slidesByItemId[agendaItem.id]?.map((s) => s.id)).toEqual([
      'passage:p0',
      'passage:p1',
      'passage:p2',
      'passage:p3',
      'passage:p4'
    ])
    expect(screen.getByTestId('slide-page-carousel-indicator')).toHaveTextContent('3 of 5')

    // Simulate save/reopen hydrate: same stamped metadata still drives the indicator.
    act(() => {
      usePresentationStore.setState({ activeSlideId: 'passage:p4' })
      useServiceFlowStore.setState({
        slidesByItemId: { [agendaItem.id]: fivePageFixture() }
      })
    })
    expect(screen.getByTestId('slide-page-carousel-indicator')).toHaveTextContent('5 of 5')
    expect(useServiceFlowStore.getState().items).toHaveLength(1)
  })

  it('clamps at first and last peer page', () => {
    render(
      <KeyboardScopeProvider>
        <CarouselUnderTest slides={pages} />
      </KeyboardScopeProvider>
    )

    const carousel = screen.getByTestId('slide-page-carousel')
    carousel.focus()
    fireEvent.keyDown(window, { key: 'ArrowLeft', bubbles: true })
    expect(usePresentationStore.getState().activeSlideId).toBe('passage:p0')

    act(() => {
      usePresentationStore.setState({ activeSlideId: 'passage:p4' })
    })
    fireEvent.keyDown(window, { key: 'ArrowRight', bubbles: true })
    expect(usePresentationStore.getState().activeSlideId).toBe('passage:p4')
    expect(usePresentationStore.getState().liveSlideId).toBe('passage:p0')
  })
})
