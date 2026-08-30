import { useEffect, useRef, type RefObject } from 'react'
import type { KeyboardShortcuts, OutputMode, ProjectSlide } from '../../../shared/types'
import type { ToastType } from '../components/ui/Toast'
import {
  JUMP_SLIDE_ACTIONS,
  jumpSlideIndex,
  matchShortcut,
  mergeWithDefaults,
  resolveJumpSlideIndex
} from '../../../shared/keyboardShortcuts'
import { useKeyboardScopeState } from '../keyboard/KeyboardScopeContext'
import {
  resolveKeyboardScope,
  type KeyboardScopeHandlers,
  type KeyboardScopeId
} from '../keyboard/scope'

export interface GlobalKeyboardShortcutDeps {
  undo: () => void
  redo: () => void
  nextSlide: () => void
  prevSlide: () => void
  isBlackout: boolean
  isLogoOnly: boolean
  isClear: boolean
  setBlackout: (active: boolean) => void
  setLogoOnly: (active: boolean) => void
  setClear: () => void
  setOutputMode: (mode: OutputMode) => void
  shortcuts: KeyboardShortcuts | undefined
  isSearchFocused: boolean
  searchQuery: string
  searchInputRef: RefObject<HTMLInputElement | null>
  setIsSearchFocused: (focused: boolean) => void
  setSearchQuery: (query: string) => void
  setHasUnsavedChanges: (dirty: boolean) => void
  toast: (message: string, type?: ToastType) => void
  handleSavePlan: () => void
  presentPreview: () => void
  nextPreviewSlide: () => void
  prevPreviewSlide: () => void
  slides: ProjectSlide[]
  setActiveSlideId: (id: string) => void
  activeScope?: KeyboardScopeId | null
  getScopeHandlers?: (id: KeyboardScopeId) => KeyboardScopeHandlers | undefined
}

function dispatchScopedHandlers(e: KeyboardEvent, deps: GlobalKeyboardShortcutDeps): boolean {
  const { activeScope, getScopeHandlers } = deps
  if (!activeScope || !getScopeHandlers) return false
  const handlers = getScopeHandlers(activeScope)
  if (!handlers) return false
  for (const [chord, handler] of Object.entries(handlers)) {
    if (matchShortcut(e, chord) && handler(e)) return true
  }
  return false
}

export function handleGlobalKeyDown(e: KeyboardEvent, deps: GlobalKeyboardShortcutDeps): void {
  const {
    undo,
    redo,
    nextSlide,
    prevSlide,
    isBlackout,
    isLogoOnly,
    isClear,
    setBlackout,
    setLogoOnly,
    setClear,
    setOutputMode,
    shortcuts,
    isSearchFocused,
    searchQuery,
    searchInputRef,
    setIsSearchFocused,
    setSearchQuery,
    setHasUnsavedChanges,
    toast,
    handleSavePlan,
    presentPreview,
    nextPreviewSlide,
    prevPreviewSlide,
    slides,
    setActiveSlideId,
    activeScope
  } = deps

  const activeShortcuts = mergeWithDefaults(shortcuts)

  if (matchShortcut(e, activeShortcuts.save)) {
    // Scoped surfaces (display-template-editor) own Ctrl+S — never save the service plan.
    if (activeScope === 'display-template-editor') {
      if (dispatchScopedHandlers(e, deps)) {
        e.preventDefault()
        return
      }
      e.preventDefault()
      return
    }
    e.preventDefault()
    handleSavePlan()
    return
  }

  const focusSearch = matchShortcut(e, activeShortcuts.search) || matchShortcut(e, 'Ctrl+K')
  if (focusSearch) {
    e.preventDefault()
    if (searchInputRef.current) {
      searchInputRef.current.focus()
      setIsSearchFocused(true)
    }
    return
  }

  if (dispatchScopedHandlers(e, deps)) {
    e.preventDefault()
    return
  }

  if (
    activeScope === 'text-entry' ||
    activeScope === 'result-list' ||
    activeScope === 'deck-editor' ||
    activeScope === 'display-template-editor'
  ) {
    return
  }

  if (matchShortcut(e, activeShortcuts.clear)) {
    if (isSearchFocused || searchQuery) {
      setSearchQuery('')
      if (searchInputRef.current) {
        searchInputRef.current.blur()
      }
      setIsSearchFocused(false)
      e.preventDefault()
    } else {
      e.preventDefault()
      if (isClear) {
        setOutputMode('live')
        toast('Resumed live output', 'info')
      } else {
        setClear()
        toast('Cleared live output display', 'warning')
      }
    }
    return
  }

  if (matchShortcut(e, activeShortcuts.blackout)) {
    e.preventDefault()
    const nextActive = !isBlackout
    setBlackout(nextActive)
    toast(nextActive ? 'Blackout Activated' : 'Blackout Deactivated', 'info')
    return
  }

  if (matchShortcut(e, activeShortcuts.logo)) {
    e.preventDefault()
    const nextActive = !isLogoOnly
    setLogoOnly(nextActive)
    toast(nextActive ? 'Logo Activated' : 'Logo Deactivated', 'info')
    return
  }

  if (matchShortcut(e, activeShortcuts.previewNextSlide)) {
    e.preventDefault()
    nextPreviewSlide()
    return
  }

  if (matchShortcut(e, activeShortcuts.previewPrevSlide)) {
    e.preventDefault()
    prevPreviewSlide()
    return
  }

  for (const jumpAction of JUMP_SLIDE_ACTIONS) {
    if (!matchShortcut(e, activeShortcuts[jumpAction])) continue
    const oneBased = jumpSlideIndex(jumpAction)
    if (oneBased === null) continue
    const idx = resolveJumpSlideIndex(oneBased, slides.length)
    e.preventDefault()
    if (idx === null) return
    setActiveSlideId(slides[idx]?.id || '')
    return
  }

  if (matchShortcut(e, activeShortcuts.goLive)) {
    e.preventDefault()
    presentPreview()
    toast('Went live with current preview slide!', 'success')
    return
  }

  if (matchShortcut(e, activeShortcuts.nextSlide)) {
    e.preventDefault()
    nextSlide()
    return
  }

  if (matchShortcut(e, activeShortcuts.prevSlide)) {
    e.preventDefault()
    prevSlide()
    return
  }

  const isCmdOrCtrl = e.metaKey || e.ctrlKey
  if (isCmdOrCtrl && e.key.toLowerCase() === 'z') {
    e.preventDefault()
    if (e.shiftKey) {
      redo()
    } else {
      undo()
    }
    setHasUnsavedChanges(true)
  } else if (isCmdOrCtrl && e.key.toLowerCase() === 'y') {
    e.preventDefault()
    redo()
    setHasUnsavedChanges(true)
  }
}

export function useGlobalKeyboardShortcuts(deps: GlobalKeyboardShortcutDeps): void {
  const { getHandlers } = useKeyboardScopeState()
  const depsRef = useRef(deps)

  useEffect(() => {
    depsRef.current = { ...deps, getScopeHandlers: getHandlers }
  })

  const {
    undo,
    redo,
    nextSlide,
    prevSlide,
    isBlackout,
    isLogoOnly,
    isClear,
    setBlackout,
    setLogoOnly,
    setClear,
    setOutputMode,
    shortcuts,
    isSearchFocused,
    searchQuery,
    toast,
    handleSavePlan,
    presentPreview,
    nextPreviewSlide,
    prevPreviewSlide,
    slides,
    setActiveSlideId
  } = deps

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      const current = depsRef.current
      handleGlobalKeyDown(e, {
        ...current,
        activeScope: resolveKeyboardScope(document.activeElement),
        getScopeHandlers: current.getScopeHandlers ?? getHandlers
      })
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [
    undo,
    redo,
    nextSlide,
    prevSlide,
    isBlackout,
    isLogoOnly,
    isClear,
    setBlackout,
    setLogoOnly,
    setClear,
    setOutputMode,
    shortcuts,
    isSearchFocused,
    searchQuery,
    toast,
    handleSavePlan,
    presentPreview,
    nextPreviewSlide,
    prevPreviewSlide,
    slides,
    setActiveSlideId,
    getHandlers
  ])
}
