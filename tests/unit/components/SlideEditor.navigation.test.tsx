import { act, fireEvent, render, screen } from '@testing-library/react'
import { SlideEditor } from '../../../src/renderer/src/components/workspace/SlideEditor'
import { ToastProvider } from '../../../src/renderer/src/components/ui/Toast'
import { KeyboardScopeProvider } from '../../../src/renderer/src/keyboard/KeyboardScopeProvider'
import { useOutputStore } from '../../../src/renderer/src/stores/outputStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import type { ProjectSlide } from '../../../src/shared/types'

const slides: ProjectSlide[] = [
  { id: 's-1', text: 'First slide', label: 'Verse 1' },
  { id: 's-2', text: 'Second slide', label: 'Chorus' }
]

describe('SlideEditor navigation contract (CLN-18)', () => {
  it('single-click calls onSelectSlide (Preview) and double-click calls onDoubleClickSlide (Live)', () => {
    const onSelectSlide = jest.fn()
    const onDoubleClickSlide = jest.fn()

    render(
      <ToastProvider>
        <KeyboardScopeProvider>
          <SlideEditor
            slides={slides}
            activeSlideId="s-1"
            onSelectSlide={onSelectSlide}
            onDoubleClickSlide={onDoubleClickSlide}
            onUpdateSlide={jest.fn()}
            onAddSlide={jest.fn()}
            onDeleteSlide={jest.fn()}
          />
        </KeyboardScopeProvider>
      </ToastProvider>
    )

    const secondCard = screen.getByText('Second slide')
    fireEvent.click(secondCard)
    expect(onSelectSlide).toHaveBeenCalledWith('s-2')
    expect(onDoubleClickSlide).not.toHaveBeenCalled()

    fireEvent.doubleClick(secondCard)
    expect(onDoubleClickSlide).toHaveBeenCalledWith('s-2')
  })

  it('single-click takes slide live in direct-live mode unless frozen (CLN-23)', () => {
    const onSelectSlide = jest.fn()
    const onDoubleClickSlide = jest.fn()
    useSettingsStore.setState({ presentationMode: 'direct-live' })
    useOutputStore.setState({ isFrozen: false })

    render(
      <ToastProvider>
        <KeyboardScopeProvider>
          <SlideEditor
            slides={slides}
            activeSlideId="s-1"
            liveSlideId="s-1"
            serviceTitle="Test Song"
            onSelectSlide={onSelectSlide}
            onDoubleClickSlide={onDoubleClickSlide}
          />
        </KeyboardScopeProvider>
      </ToastProvider>
    )

    const secondCard = screen.getByText('Second slide')
    fireEvent.click(secondCard)
    expect(onSelectSlide).toHaveBeenCalledWith('s-2')
    expect(onDoubleClickSlide).toHaveBeenCalledWith('s-2')

    onSelectSlide.mockClear()
    onDoubleClickSlide.mockClear()
    act(() => {
      useOutputStore.setState({ isFrozen: true })
    })

    fireEvent.click(secondCard)
    expect(onSelectSlide).toHaveBeenCalledWith('s-2')
    expect(onDoubleClickSlide).not.toHaveBeenCalled()
  })
})
