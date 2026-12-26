import { handleGlobalKeyDown } from '../../../src/renderer/src/hooks/useGlobalKeyboardShortcuts'
import type { GlobalKeyboardShortcutDeps } from '../../../src/renderer/src/hooks/useGlobalKeyboardShortcuts'
import { resolveKeyboardScope } from '../../../src/renderer/src/keyboard/scope'
import { DEFAULT_SHORTCUTS } from '../../../src/shared/keyboardShortcuts'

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
  it('leaves native slider keys local while keeping blackout available', () => {
    const slider = document.createElement('input')
    slider.type = 'range'
    const d = deps()
    for (const k of [
      'ArrowRight',
      'ArrowLeft',
      'ArrowUp',
      'ArrowDown',
      'Home',
      'End',
      'PageUp',
      'PageDown',
      ' ',
      'Enter'
    ]) {
      const event = key({ key: k })
      jest.spyOn(event, 'composedPath').mockReturnValue([slider])
      handleGlobalKeyDown(event, d)
      expect(event.defaultPrevented).toBe(false)
    }
    expect(d.nextSlide).not.toHaveBeenCalled()
    expect(d.prevSlide).not.toHaveBeenCalled()
    expect(d.presentPreview).not.toHaveBeenCalled()
    const emergency = key({ key: 'b', ctrlKey: true })
    jest.spyOn(emergency, 'composedPath').mockReturnValue([slider])
    handleGlobalKeyDown(emergency, d)
    expect(d.setBlackout).toHaveBeenCalled()
  })
  it('clears public output on the first Escape even with a stale library search', () => {
    const panel = document.createElement('aside')
    panel.setAttribute('data-public-controls', '')
    const event = key({ key: 'Escape' })
    jest.spyOn(event, 'composedPath').mockReturnValue([panel])
    const d = deps({ searchQuery: 'grace', activeScope: 'text-entry' })
    handleGlobalKeyDown(event, d)
    expect(d.setClear).toHaveBeenCalledTimes(1)
    expect(d.setSearchQuery).not.toHaveBeenCalled()
  })

  it('protects Live during close decisions even on body while retaining emergency blackout', () => {
    for (const activeScope of [null, 'text-entry'] as const) {
      const d = deps({ closeDecisionOpen: true, activeScope })
      for (const value of [' ', 'ArrowDown', 'ArrowUp', 'Escape'])
        handleGlobalKeyDown(key({ key: value }), d)
      handleGlobalKeyDown(key({ key: 's', ctrlKey: true }), d)
      expect(d.handleSavePlan).not.toHaveBeenCalled()
      expect(d.presentPreview).not.toHaveBeenCalled()
      expect(d.nextSlide).not.toHaveBeenCalled()
      expect(d.prevSlide).not.toHaveBeenCalled()
      expect(d.setClear).not.toHaveBeenCalled()
      handleGlobalKeyDown(key({ key: 'b', ctrlKey: true }), d)
      expect(d.setBlackout).toHaveBeenCalledWith(true)
    }
  })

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
    expect(cleared.setClear).toHaveBeenCalledTimes(1)
    expect(cleared.setOutputMode).not.toHaveBeenCalled()
  })

  it('does not toggle blackout or logo from a text-entry scope', () => {
    const d = deps({ activeScope: 'text-entry' })
    handleGlobalKeyDown(key({ key: 'b', ctrlKey: true }), d)
    expect(d.setBlackout).not.toHaveBeenCalled()
    handleGlobalKeyDown(key({ key: 'l', ctrlKey: true }), d)
    expect(d.setLogoOnly).not.toHaveBeenCalled()
  })

  it('still saves and focuses search from a text-entry scope', () => {
    const input = document.createElement('input')
    document.body.appendChild(input)
    const d = deps({ activeScope: 'text-entry', searchInputRef: { current: input } })
    handleGlobalKeyDown(key({ key: 's', ctrlKey: true }), d)
    expect(d.handleSavePlan).toHaveBeenCalledTimes(1)
    handleGlobalKeyDown(key({ key: 'f', ctrlKey: true }), d)
    expect(d.setIsSearchFocused).toHaveBeenCalledWith(true)
    input.remove()
  })

  it('does not advance live slides while a text-entry scope is active', () => {
    const d = deps({ activeScope: 'text-entry' })
    handleGlobalKeyDown(key({ key: 'ArrowRight' }), d)
    expect(d.nextSlide).not.toHaveBeenCalled()
  })

  it('does not clear output on Escape inside a text-entry scope', () => {
    const d = deps({ activeScope: 'text-entry' })
    handleGlobalKeyDown(key({ key: 'Escape' }), d)
    expect(d.setClear).not.toHaveBeenCalled()
    expect(d.setOutputMode).not.toHaveBeenCalled()
  })

  it('does not let media-grid claim keys from a nested text input', () => {
    const getScopeHandlers = jest.fn(() => ({
      ArrowRight: () => true,
      Escape: () => true
    }))
    const d = deps({
      activeScope: 'text-entry',
      getScopeHandlers
    })
    handleGlobalKeyDown(key({ key: 'ArrowRight' }), d)
    expect(d.nextSlide).not.toHaveBeenCalled()
    handleGlobalKeyDown(key({ key: 'b', ctrlKey: true }), d)
    expect(d.setBlackout).not.toHaveBeenCalled()
    handleGlobalKeyDown(key({ key: 'Escape' }), d)
    expect(d.setClear).not.toHaveBeenCalled()
  })

  it('lets a registered scope claim arrows and Escape before live navigation', () => {
    const getScopeHandlers = jest.fn(() => ({
      ArrowRight: () => true,
      ArrowLeft: () => true,
      Escape: () => true
    }))
    const d = deps({ activeScope: 'media-grid', getScopeHandlers })
    handleGlobalKeyDown(key({ key: 'ArrowRight' }), d)
    expect(d.nextSlide).not.toHaveBeenCalled()
    handleGlobalKeyDown(key({ key: 'Escape' }), d)
    expect(d.setClear).not.toHaveBeenCalled()
  })

  it('does not advance live slides while a result-list scope is active', () => {
    const d = deps({ activeScope: 'result-list' })
    handleGlobalKeyDown(key({ key: 'ArrowRight' }), d)
    expect(d.nextSlide).not.toHaveBeenCalled()
    handleGlobalKeyDown(key({ key: 'ArrowLeft' }), d)
    expect(d.prevSlide).not.toHaveBeenCalled()
  })

  it('routes deck undo to its scope and blocks agenda undo and live shortcuts', () => {
    const deckUndo = jest.fn(() => true)
    const d = deps({
      activeScope: 'deck-editor',
      getScopeHandlers: () => ({ 'Ctrl+Z': deckUndo })
    })
    handleGlobalKeyDown(key({ key: 'z', ctrlKey: true }), d)
    expect(deckUndo).toHaveBeenCalledTimes(1)
    expect(d.undo).not.toHaveBeenCalled()

    handleGlobalKeyDown(key({ key: 'ArrowRight' }), d)
    expect(d.nextSlide).not.toHaveBeenCalled()
  })

  it('lets deck-editor Escape clear selection without live-output clear', () => {
    const deckEscape = jest.fn(() => true)
    const d = deps({
      activeScope: 'deck-editor',
      getScopeHandlers: () => ({ Escape: deckEscape })
    })
    handleGlobalKeyDown(key({ key: 'Escape' }), d)
    expect(deckEscape).toHaveBeenCalledTimes(1)
    expect(d.setClear).not.toHaveBeenCalled()
    expect(d.setOutputMode).not.toHaveBeenCalled()
  })

  it('blocks live clear when deck-editor is active even without an Escape handler', () => {
    const d = deps({ activeScope: 'deck-editor' })
    handleGlobalKeyDown(key({ key: 'Escape' }), d)
    expect(d.setClear).not.toHaveBeenCalled()
  })

  it('routes display-template-editor undo and blocks agenda undo and live shortcuts', () => {
    const templateUndo = jest.fn(() => true)
    const d = deps({
      activeScope: 'display-template-editor',
      getScopeHandlers: () => ({ 'Ctrl+Z': templateUndo })
    })
    handleGlobalKeyDown(key({ key: 'z', ctrlKey: true }), d)
    expect(templateUndo).toHaveBeenCalledTimes(1)
    expect(d.undo).not.toHaveBeenCalled()

    handleGlobalKeyDown(key({ key: 'ArrowRight' }), d)
    expect(d.nextSlide).not.toHaveBeenCalled()
    handleGlobalKeyDown(key({ key: 'ArrowLeft' }), d)
    expect(d.prevSlide).not.toHaveBeenCalled()
  })

  it('lets display-template-editor Escape clear selection without live-output clear', () => {
    const templateEscape = jest.fn(() => true)
    const d = deps({
      activeScope: 'display-template-editor',
      getScopeHandlers: () => ({ Escape: templateEscape })
    })
    handleGlobalKeyDown(key({ key: 'Escape' }), d)
    expect(templateEscape).toHaveBeenCalledTimes(1)
    expect(d.setClear).not.toHaveBeenCalled()
    expect(d.setOutputMode).not.toHaveBeenCalled()
  })

  it('blocks live clear when display-template-editor is active even without an Escape handler', () => {
    const d = deps({ activeScope: 'display-template-editor' })
    handleGlobalKeyDown(key({ key: 'Escape' }), d)
    expect(d.setClear).not.toHaveBeenCalled()
  })

  it('does not toggle blackout while display-template-editor is active', () => {
    const d = deps({ activeScope: 'display-template-editor' })
    handleGlobalKeyDown(key({ key: 'b', ctrlKey: true }), d)
    expect(d.setBlackout).not.toHaveBeenCalled()
  })

  it('routes Ctrl+S to display-template-editor and skips saving the service plan', () => {
    const templateSave = jest.fn(() => true)
    const d = deps({
      activeScope: 'display-template-editor',
      getScopeHandlers: () => ({ 'Ctrl+S': templateSave })
    })
    handleGlobalKeyDown(key({ key: 's', ctrlKey: true }), d)
    expect(templateSave).toHaveBeenCalledTimes(1)
    expect(d.handleSavePlan).not.toHaveBeenCalled()
  })

  it('skips service-plan save under display-template-editor even without a Ctrl+S handler', () => {
    const d = deps({ activeScope: 'display-template-editor', getScopeHandlers: () => ({}) })
    handleGlobalKeyDown(key({ key: 's', ctrlKey: true }), d)
    expect(d.handleSavePlan).not.toHaveBeenCalled()
  })

  it('dispatches every default binding when no scope is focused', () => {
    const d = deps()
    handleGlobalKeyDown(key({ key: 'ArrowRight' }), d)
    expect(d.nextSlide).toHaveBeenCalledTimes(1)
    handleGlobalKeyDown(key({ key: 'ArrowLeft' }), d)
    expect(d.prevSlide).toHaveBeenCalledTimes(1)
    handleGlobalKeyDown(key({ key: 'ArrowRight', shiftKey: true }), d)
    expect(d.nextPreviewSlide).toHaveBeenCalledTimes(1)
    handleGlobalKeyDown(key({ key: 'ArrowLeft', shiftKey: true }), d)
    expect(d.prevPreviewSlide).toHaveBeenCalledTimes(1)
    handleGlobalKeyDown(key({ key: ' ' }), d)
    expect(d.presentPreview).toHaveBeenCalledTimes(1)
    handleGlobalKeyDown(key({ key: 'b', ctrlKey: true }), d)
    expect(d.setBlackout).toHaveBeenCalledWith(true)
    handleGlobalKeyDown(key({ key: 'l', ctrlKey: true }), d)
    expect(d.setLogoOnly).toHaveBeenCalledWith(true)
    handleGlobalKeyDown(key({ key: 'Escape' }), d)
    expect(d.setClear).toHaveBeenCalledTimes(1)
    handleGlobalKeyDown(key({ key: 's', ctrlKey: true }), d)
    expect(d.handleSavePlan).toHaveBeenCalledTimes(1)
    const searchInput = document.createElement('input')
    document.body.appendChild(searchInput)
    const withSearch = deps({ searchInputRef: { current: searchInput } })
    handleGlobalKeyDown(key({ key: 'f', ctrlKey: true }), withSearch)
    expect(withSearch.setIsSearchFocused).toHaveBeenCalledWith(true)
    searchInput.remove()
    handleGlobalKeyDown(key({ key: '1' }), d)
    expect(d.setActiveSlideId).toHaveBeenCalledWith('s1')
    expect(DEFAULT_SHORTCUTS.nextSlide).toBe('ArrowRight')
  })

  it('focuses workspace panels via workspace shortcuts (VRS-196)', () => {
    const onFocusWorkspacePanel = jest.fn()
    const d = deps({
      onFocusWorkspacePanel,
      workspacePresentPanelIds: ['service-flow', 'editor-viewer'],
      workspaceActivePanelId: 'service-flow'
    })
    handleGlobalKeyDown(key({ key: '4', ctrlKey: true, altKey: true }), d)
    expect(onFocusWorkspacePanel).toHaveBeenCalledWith('editor-viewer')
  })

  it('dispatches ArrowDown/ArrowUp as nextSlide/prevSlide and ignores select/dialog targets (CLN-18)', () => {
    const d = deps()
    handleGlobalKeyDown(key({ key: 'ArrowDown' }), d)
    expect(d.nextSlide).toHaveBeenCalledTimes(1)
    handleGlobalKeyDown(key({ key: 'ArrowUp' }), d)
    expect(d.prevSlide).toHaveBeenCalledTimes(1)

    const select = document.createElement('select')
    expect(resolveKeyboardScope(select)).toBe('text-entry')

    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    const btn = document.createElement('button')
    dialog.appendChild(btn)
    expect(resolveKeyboardScope(btn)).toBe('text-entry')
  })

  it('routes song-editor undo/redo/Escape to its scope and blocks agenda undo and live shortcuts (CLN-21)', () => {
    const songUndo = jest.fn(() => true)
    const songRedo = jest.fn(() => true)
    const songEscape = jest.fn(() => true)
    const d = deps({
      activeScope: 'song-editor',
      getScopeHandlers: () => ({
        'Ctrl+Z': songUndo,
        'Ctrl+Shift+Z': songRedo,
        'Ctrl+Y': songRedo,
        Escape: songEscape
      })
    })
    handleGlobalKeyDown(key({ key: 'z', ctrlKey: true }), d)
    expect(songUndo).toHaveBeenCalledTimes(1)
    expect(d.undo).not.toHaveBeenCalled()

    handleGlobalKeyDown(key({ key: 'z', ctrlKey: true, shiftKey: true }), d)
    expect(songRedo).toHaveBeenCalledTimes(1)
    expect(d.redo).not.toHaveBeenCalled()

    handleGlobalKeyDown(key({ key: 'Escape' }), d)
    expect(songEscape).toHaveBeenCalledTimes(1)
    expect(d.setClear).not.toHaveBeenCalled()
    expect(d.setOutputMode).not.toHaveBeenCalled()

    handleGlobalKeyDown(key({ key: 'ArrowRight' }), d)
    expect(d.nextSlide).not.toHaveBeenCalled()
    handleGlobalKeyDown(key({ key: 'b', ctrlKey: true }), d)
    expect(d.setBlackout).not.toHaveBeenCalled()
  })

  it('triggers toggleFreeze on Ctrl+Shift+E when not in an editor scope (CLN-22)', () => {
    const toggleFreeze = jest.fn()
    const d = deps({ toggleFreeze })
    handleGlobalKeyDown(key({ key: 'E', ctrlKey: true, shiftKey: true }), d)
    expect(toggleFreeze).toHaveBeenCalledTimes(1)
  })
})

it('closing a menu with Escape preserves the live output', () => {
  const d = deps()
  const menu = document.createElement('div')
  menu.setAttribute('role', 'menu')
  const item = menu.appendChild(document.createElement('button'))
  document.body.appendChild(menu)
  const listener = (event: KeyboardEvent): void => handleGlobalKeyDown(event, d)
  window.addEventListener('keydown', listener)
  try {
    item.dispatchEvent(key({ key: 'Escape' }))
    expect(d.setClear).not.toHaveBeenCalled()
  } finally {
    window.removeEventListener('keydown', listener)
    menu.remove()
  }
})
