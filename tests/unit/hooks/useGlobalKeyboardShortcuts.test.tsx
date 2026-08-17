import { handleGlobalKeyDown } from '../../../src/renderer/src/hooks/useGlobalKeyboardShortcuts'
import type { GlobalKeyboardShortcutDeps } from '../../../src/renderer/src/hooks/useGlobalKeyboardShortcuts'

function key(init: KeyboardEventInit): KeyboardEvent {
  return new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
}

function deps(overrides: Partial<GlobalKeyboardShortcutDeps> = {}): GlobalKeyboardShortcutDeps {
  return {
    undo: jest.fn(),
    redo: jest.fn(),
    nextSlide: jest.fn(),
    prevSlide: jest.fn(),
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
    nextPreviewSlide: jest.fn(),
    prevPreviewSlide: jest.fn(),
    slides: [
      { id: 's1', text: 'One' },
      { id: 's2', text: 'Two' }
    ],
    setActiveSlideId: jest.fn(),
    ...overrides
  }
}

describe('handleGlobalKeyDown', () => {
  it('saves, focuses search via Ctrl+K, and goes live via presentPreview', () => {
    const input = document.createElement('input')
    document.body.appendChild(input)
    const d = deps({ searchInputRef: { current: input } })
    handleGlobalKeyDown(key({ key: 's', ctrlKey: true }), d)
    expect(d.handleSavePlan).toHaveBeenCalledTimes(1)

    handleGlobalKeyDown(key({ key: 'k', ctrlKey: true }), d)
    expect(d.setIsSearchFocused).toHaveBeenCalledWith(true)
    input.blur()
    input.remove()

    const live = deps()
    handleGlobalKeyDown(key({ key: ' ' }), live)
    expect(live.presentPreview).toHaveBeenCalledTimes(1)
    expect(live.toast).toHaveBeenCalledWith('Went live with current preview slide!', 'success')
  })

  it('clears search on Escape when search is focused, otherwise toggles clear', () => {
    const search = deps({ isSearchFocused: true, searchQuery: 'hello' })
    handleGlobalKeyDown(key({ key: 'Escape' }), search)
    expect(search.setSearchQuery).toHaveBeenCalledWith('')
    expect(search.setClear).not.toHaveBeenCalled()

    const live = deps({ isClear: false })
    handleGlobalKeyDown(key({ key: 'Escape' }), live)
    expect(live.setClear).toHaveBeenCalled()

    const cleared = deps({ isClear: true })
    handleGlobalKeyDown(key({ key: 'Escape' }), cleared)
    expect(cleared.setOutputMode).toHaveBeenCalledWith('live')
  })

  it('runs blackout and logo before the typing gate', () => {
    const input = document.createElement('input')
    document.body.appendChild(input)
    input.focus()
    const d = deps()
    handleGlobalKeyDown(key({ key: 'b', ctrlKey: true }), d)
    expect(d.setBlackout).toHaveBeenCalledWith(true)
    handleGlobalKeyDown(key({ key: 'l', ctrlKey: true }), d)
    expect(d.setLogoOnly).toHaveBeenCalledWith(true)
    input.remove()
  })

  it('does not advance live slides while typing', () => {
    const input = document.createElement('input')
    document.body.appendChild(input)
    input.focus()
    const d = deps()
    handleGlobalKeyDown(key({ key: 'ArrowRight' }), d)
    expect(d.nextSlide).not.toHaveBeenCalled()
    input.remove()
  })
})
