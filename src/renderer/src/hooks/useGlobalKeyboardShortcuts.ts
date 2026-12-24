import { useLayoutEffect, useEffect, useRef, type RefObject } from 'react'
import type { KeyboardShortcuts, OutputMode, ProjectSlide } from '../../../shared/types'
import type { WorkspacePanelId } from '../../../shared/workspacePanels'
import { WORKSPACE_PANEL_IDS } from '../../../shared/workspacePanels'
import type { ToastType } from '../components/ui/Toast'
import {
  JUMP_SLIDE_ACTIONS,
  jumpSlideIndex,
  matchShortcut,
  mergeWithDefaults,
  resolveJumpSlideIndex,
  type ShortcutActionId
} from '../../../shared/keyboardShortcuts'
import { useKeyboardScopeState } from '../keyboard/KeyboardScopeContext'
import {
  resolveKeyboardScope,
  type KeyboardScopeHandlers,
  type KeyboardScopeId
} from '../keyboard/scope'
import { useOutputStore } from '../stores/outputStore'
import { useDocumentWorkspaceStore } from '../stores/documentWorkspaceStore'
import { isDocumentPanelVisible } from '../workspace/documentPanelDock'
import { routeDocumentCommand } from '../documents/commandRouter'
import { operatorCommandBus, type OperatorCommandId } from '../commands/operatorCommandBus'

function dispatchOrFallback(
  commandId: OperatorCommandId,
  fallback: () => void,
  params?: Record<string, unknown>
): void {
  if (operatorCommandBus.hasHandler(commandId)) {
    void operatorCommandBus.dispatch({ commandId, params, source: 'keyboard' })
    return
  }
  fallback()
}

export interface GlobalKeyboardShortcutDeps {
  closeDecisionOpen?: boolean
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
  toggleFreeze?: () => void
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
  onFocusWorkspacePanel?: (id: WorkspacePanelId) => void
  onToggleOutputPreview?: () => void
  onToggleEditorFocus?: () => void
  onMaximizeActiveWorkspacePanel?: () => void
  onCycleWorkspacePanel?: () => void
  workspacePresentPanelIds?: readonly WorkspacePanelId[]
  workspaceActivePanelId?: WorkspacePanelId | null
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

function handleWorkspaceShortcuts(e: KeyboardEvent, deps: GlobalKeyboardShortcutDeps): boolean {
  const {
    shortcuts,
    onFocusWorkspacePanel,
    onToggleOutputPreview,
    onToggleEditorFocus,
    onMaximizeActiveWorkspacePanel,
    onCycleWorkspacePanel,
    workspacePresentPanelIds = [],
    workspaceActivePanelId = null
  } = deps
  if (
    !onFocusWorkspacePanel &&
    !onToggleOutputPreview &&
    !onToggleEditorFocus &&
    !onMaximizeActiveWorkspacePanel &&
    !onCycleWorkspacePanel
  ) {
    return false
  }

  const activeShortcuts = mergeWithDefaults(shortcuts)
  const focusMap: Array<[ShortcutActionId, WorkspacePanelId]> = [
    ['focusAgenda', 'service-flow'],
    ['focusLibrary', 'library-browser'],
    ['focusLiveTranscript', 'live-transcript'],
    ['focusEditorViewer', 'editor-viewer'],
    ['focusOutputPreview', 'output-preview'],
    ['focusMediaBrowser', 'media-browser']
  ]

  for (const [actionId, panelId] of focusMap) {
    if (matchShortcut(e, activeShortcuts[actionId])) {
      e.preventDefault()
      onFocusWorkspacePanel?.(panelId)
      return true
    }
  }

  if (onToggleOutputPreview && matchShortcut(e, activeShortcuts.toggleOutputPreview)) {
    e.preventDefault()
    onToggleOutputPreview()
    return true
  }

  if (onToggleEditorFocus && matchShortcut(e, activeShortcuts.toggleEditorFocus)) {
    e.preventDefault()
    onToggleEditorFocus()
    return true
  }

  if (onMaximizeActiveWorkspacePanel && matchShortcut(e, activeShortcuts.maximizeActivePanel)) {
    e.preventDefault()
    onMaximizeActiveWorkspacePanel()
    return true
  }

  if (onCycleWorkspacePanel && matchShortcut(e, activeShortcuts.cycleWorkspacePanel)) {
    e.preventDefault()
    const present = WORKSPACE_PANEL_IDS.filter((id) => workspacePresentPanelIds.includes(id))
    if (present.length === 0) return true
    const currentIdx = workspaceActivePanelId ? present.indexOf(workspaceActivePanelId) : -1
    const next = present[(currentIdx + 1) % present.length]
    onFocusWorkspacePanel?.(next)
    onCycleWorkspacePanel()
    return true
  }

  return false
}

export function handleGlobalKeyDown(e: KeyboardEvent, deps: GlobalKeyboardShortcutDeps): void {
  // Dismissing a menu can move focus back to its trigger before the event reaches window.
  if (
    e.defaultPrevented ||
    e
      .composedPath()
      .some(
        (node) =>
          node instanceof Element &&
          node.matches('[role="menu"], [role="menuitem"], [role="listbox"]')
      )
  )
    return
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
    toggleFreeze,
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

  // Native save pickers can return focus to body. While deciding whether to
  // close, keep emergency controls available and let Escape dismiss the dialog.
  const deciding =
    deps.closeDecisionOpen ||
    e
      .composedPath()
      .some((node) => node instanceof Element && node.matches('[data-kbd-scope="unsaved-changes"]'))
  if (
    e
      .composedPath()
      .some(
        (node) =>
          node instanceof Element &&
          node.matches('[data-public-controls], [data-emergency-shortcuts-only]')
      )
  ) {
    const shortcutAllowed =
      activeScope !== 'text-entry' || e.ctrlKey || e.altKey || e.metaKey || e.key === 'Escape'
    if (!e.repeat && shortcutAllowed) {
      if (matchShortcut(e, activeShortcuts.clear)) handleClear(true)
      else handleEmergency()
    }
    return
  }
  if (deciding) {
    handleEmergency()
    return
  }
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
    const activeDocument = useDocumentWorkspaceStore.getState().getActiveSession()
    if (
      (activeDocument?.kind === 'song' || activeDocument?.kind === 'slide-deck') &&
      activeDocument.commands.canSave &&
      isDocumentPanelVisible(activeDocument.id)
    ) {
      e.preventDefault()
      void routeDocumentCommand('save')
      return
    }
    e.preventDefault()
    dispatchOrFallback('app.save_project', handleSavePlan)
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

  if (
    deps.onToggleEditorFocus &&
    matchShortcut(e, activeShortcuts.toggleEditorFocus) &&
    activeScope !== 'display-template-editor'
  ) {
    e.preventDefault()
    if (!e.repeat) deps.onToggleEditorFocus()
    return
  }
  if (dispatchScopedHandlers(e, deps)) {
    e.preventDefault()
    return
  }

  if (
    activeScope !== 'text-entry' &&
    activeScope !== 'deck-editor' &&
    activeScope !== 'display-template-editor' &&
    activeScope !== 'song-editor' &&
    handleWorkspaceShortcuts(e, deps)
  ) {
    return
  }

  if (
    activeScope === 'text-entry' ||
    activeScope === 'result-list' ||
    activeScope === 'deck-editor' ||
    activeScope === 'display-template-editor' ||
    activeScope === 'song-editor'
  ) {
    return
  }

  if (matchShortcut(e, activeShortcuts.clear)) return handleClear()
  function handleClear(fromPublicControls = false): void {
    // Sending disables its button, which can return focus to the body.
    // A previous search must not consume the next emergency clear.
    const retainQuery =
      (isClear || useOutputStore.getState().publicLayersActive) &&
      document.activeElement !== searchInputRef.current
    if (!fromPublicControls && !retainQuery && (isSearchFocused || searchQuery)) {
      setSearchQuery('')
      if (searchInputRef.current) {
        searchInputRef.current.blur()
      }
      setIsSearchFocused(false)
      e.preventDefault()
    } else {
      e.preventDefault()
      if (isClear) {
        dispatchOrFallback('live.clear', () => setOutputMode('live'))
        toast('Resumed live output', 'info')
      } else {
        dispatchOrFallback('live.clear', setClear)
        toast('Cleared live output display', 'warning')
      }
    }
    return
  }

  if (handleEmergency()) return
  function handleEmergency(): boolean {
    if (matchShortcut(e, activeShortcuts.blackout)) {
      e.preventDefault()
      const nextActive = !isBlackout
      dispatchOrFallback('live.blackout', () => setBlackout(nextActive), { active: nextActive })
      toast(nextActive ? 'Blackout Activated' : 'Blackout Deactivated', 'info')
      return true
    }

    if (matchShortcut(e, activeShortcuts.logo)) {
      e.preventDefault()
      const nextActive = !isLogoOnly
      dispatchOrFallback('live.logo', () => setLogoOnly(nextActive), { active: nextActive })
      toast(nextActive ? 'Logo Activated' : 'Logo Deactivated', 'info')
      return true
    }

    if (toggleFreeze && matchShortcut(e, activeShortcuts.freeze)) {
      e.preventDefault()
      dispatchOrFallback('live.freeze', toggleFreeze)
      return true
    }

    return false
  }
  // Native range controls own their navigation keys. Keep emergency
  // shortcuts above this guard, and never take Preview while scrubbing.
  if (
    e.composedPath().some((node) => node instanceof HTMLInputElement && node.type === 'range') &&
    [
      'ArrowLeft',
      'ArrowRight',
      'ArrowUp',
      'ArrowDown',
      'Home',
      'End',
      'PageUp',
      'PageDown',
      ' ',
      'Enter'
    ].includes(e.key)
  )
    return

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
    dispatchOrFallback('live.take', presentPreview)
    toast('Went live with current preview slide!', 'success')
    return
  }

  if (matchShortcut(e, activeShortcuts.nextSlide) || matchShortcut(e, 'ArrowDown')) {
    e.preventDefault()
    dispatchOrFallback('live.next', nextSlide)
    return
  }

  if (matchShortcut(e, activeShortcuts.prevSlide) || matchShortcut(e, 'ArrowUp')) {
    e.preventDefault()
    dispatchOrFallback('live.previous', prevSlide)
    return
  }

  const isCmdOrCtrl = e.metaKey || e.ctrlKey
  if (isCmdOrCtrl && e.key.toLowerCase() === 'z') {
    e.preventDefault()
    if (e.shiftKey) {
      dispatchOrFallback('app.redo', redo)
    } else {
      dispatchOrFallback('app.undo', undo)
    }
    setHasUnsavedChanges(true)
  } else if (isCmdOrCtrl && e.key.toLowerCase() === 'y') {
    e.preventDefault()
    dispatchOrFallback('app.redo', redo)
    setHasUnsavedChanges(true)
  }
}

export function useGlobalKeyboardShortcuts(deps: GlobalKeyboardShortcutDeps): void {
  const { getHandlers } = useKeyboardScopeState()
  const depsRef = useRef(deps)

  useLayoutEffect(() => {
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
    toggleFreeze,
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
    toggleFreeze,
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
