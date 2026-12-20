import type { KeyboardShortcuts } from './types'

export type ShortcutCategory =
  | 'navigation'
  | 'presentation'
  | 'outputs'
  | 'application'
  | 'workspace'

export type ShortcutActionId = keyof KeyboardShortcuts

export interface ShortcutActionMeta {
  id: ShortcutActionId
  label: string
  category: ShortcutCategory
}

export const SHORTCUT_CATEGORY_LABELS: Record<ShortcutCategory, string> = {
  navigation: 'Navigation',
  presentation: 'Presentation',
  outputs: 'Outputs',
  application: 'Application',
  workspace: 'Workspace'
}

/** Single source of default bindings (VRS-071). */
export const DEFAULT_SHORTCUTS: KeyboardShortcuts = {
  nextSlide: 'ArrowRight',
  prevSlide: 'ArrowLeft',
  previewNextSlide: 'Shift+ArrowRight',
  previewPrevSlide: 'Shift+ArrowLeft',
  jumpSlide1: '1',
  jumpSlide2: '2',
  jumpSlide3: '3',
  jumpSlide4: '4',
  jumpSlide5: '5',
  jumpSlide6: '6',
  jumpSlide7: '7',
  jumpSlide8: '8',
  jumpSlide9: '9',
  goLive: 'Space',
  suppressScripture: 'Ctrl+Shift+S',
  freeze: 'Ctrl+Shift+F',
  blackout: 'Ctrl+B',
  logo: 'Ctrl+L',
  clear: 'Escape',
  save: 'Ctrl+S',
  search: 'Ctrl+F',
  focusAgenda: 'Ctrl+Alt+1',
  focusLibrary: 'Ctrl+Alt+2',
  focusLiveTranscript: 'Ctrl+Alt+3',
  focusEditorViewer: 'Ctrl+Alt+4',
  focusOutputPreview: 'Ctrl+Alt+5',
  focusMediaBrowser: 'Ctrl+Alt+6',
  toggleOutputPreview: 'Ctrl+Shift+O',
  toggleEditorFocus: 'Ctrl+Shift+E',
  maximizeActivePanel: 'Ctrl+Shift+M',
  cycleWorkspacePanel: 'Ctrl+`'
}

export const SHORTCUT_ACTIONS: ShortcutActionMeta[] = [
  { id: 'nextSlide', label: 'Next Live Slide', category: 'navigation' },
  { id: 'prevSlide', label: 'Previous Live Slide', category: 'navigation' },
  { id: 'previewNextSlide', label: 'Next Preview Slide', category: 'navigation' },
  { id: 'previewPrevSlide', label: 'Previous Preview Slide', category: 'navigation' },
  { id: 'jumpSlide1', label: 'Jump to Preview Slide 1', category: 'navigation' },
  { id: 'jumpSlide2', label: 'Jump to Preview Slide 2', category: 'navigation' },
  { id: 'jumpSlide3', label: 'Jump to Preview Slide 3', category: 'navigation' },
  { id: 'jumpSlide4', label: 'Jump to Preview Slide 4', category: 'navigation' },
  { id: 'jumpSlide5', label: 'Jump to Preview Slide 5', category: 'navigation' },
  { id: 'jumpSlide6', label: 'Jump to Preview Slide 6', category: 'navigation' },
  { id: 'jumpSlide7', label: 'Jump to Preview Slide 7', category: 'navigation' },
  { id: 'jumpSlide8', label: 'Jump to Preview Slide 8', category: 'navigation' },
  { id: 'jumpSlide9', label: 'Jump to Preview Slide 9', category: 'navigation' },
  { id: 'goLive', label: 'Go Live', category: 'presentation' },
  { id: 'suppressScripture', label: 'Pause automatic scripture display', category: 'outputs' },
  { id: 'freeze', label: 'Freeze Output', category: 'outputs' },
  { id: 'blackout', label: 'Blackout', category: 'outputs' },
  { id: 'logo', label: 'Logo Mode', category: 'outputs' },
  { id: 'clear', label: 'Clear Output', category: 'outputs' },
  { id: 'save', label: 'Save Plan', category: 'application' },
  { id: 'search', label: 'Focus Search', category: 'application' },
  { id: 'focusAgenda', label: 'Focus Agenda Panel', category: 'workspace' },
  { id: 'focusLibrary', label: 'Focus Library Panel', category: 'workspace' },
  { id: 'focusLiveTranscript', label: 'Focus Live Transcript Panel', category: 'workspace' },
  { id: 'focusEditorViewer', label: 'Focus Editor / Viewer Panel', category: 'workspace' },
  { id: 'focusOutputPreview', label: 'Focus Output Preview Panel', category: 'workspace' },
  { id: 'focusMediaBrowser', label: 'Focus Media Browser Panel', category: 'workspace' },
  { id: 'toggleOutputPreview', label: 'Toggle Output Preview Visibility', category: 'workspace' },
  { id: 'toggleEditorFocus', label: 'Toggle Editor Focus', category: 'workspace' },
  { id: 'maximizeActivePanel', label: 'Maximize / Restore Active Panel', category: 'workspace' },
  { id: 'cycleWorkspacePanel', label: 'Cycle Workspace Panels', category: 'workspace' }
]

/** Chords that must not be reassigned (OS / edit / reserved aliases). */
export const RESERVED_SHORTCUTS = [
  'Ctrl+Z',
  'Ctrl+Y',
  'Ctrl+C',
  'Ctrl+V',
  'Ctrl+X',
  'Ctrl+A',
  'Ctrl+K'
] as const

export const JUMP_SLIDE_ACTIONS: ShortcutActionId[] = [
  'jumpSlide1',
  'jumpSlide2',
  'jumpSlide3',
  'jumpSlide4',
  'jumpSlide5',
  'jumpSlide6',
  'jumpSlide7',
  'jumpSlide8',
  'jumpSlide9'
]

/** Normalize a chord string for comparison (case-insensitive base key, ordered modifiers). */
export function normalizeChord(binding: string): string {
  if (binding == null) return ''
  let raw = binding.trim()
  // Lone space key before trim emptied the string
  if (!raw && /\s/.test(binding)) raw = 'Space'
  if (!raw) return ''

  // A literal plus is also the chord delimiter. Persist an unambiguous key name.
  if (raw === '+' || raw.endsWith('++')) raw = raw.slice(0, -1) + 'Plus'
  const parts = raw
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean)
  if (parts.length === 0) return ''

  const baseRaw = parts[parts.length - 1]
  const mods = parts.slice(0, -1).map((m) => m.toLowerCase())

  const ordered: string[] = []
  if (mods.some((m) => m === 'ctrl' || m === 'control' || m === 'meta' || m === 'cmd')) {
    ordered.push('Ctrl')
  }
  if (mods.some((m) => m === 'alt' || m === 'option')) {
    ordered.push('Alt')
  }
  if (mods.some((m) => m === 'shift')) {
    ordered.push('Shift')
  }

  let key = baseRaw
  if (key === ' ') key = 'Space'
  if (key.length === 1) {
    key = key.toUpperCase()
  } else if (/^space$/i.test(key)) {
    key = 'Space'
  } else if (/^escape$/i.test(key) || /^esc$/i.test(key)) {
    key = 'Escape'
  } else if (/^arrow(left|right|up|down)$/i.test(key)) {
    const dir = key.replace(/^arrow/i, '')
    key = `Arrow${dir.charAt(0).toUpperCase()}${dir.slice(1).toLowerCase()}`
  } else {
    key = key.charAt(0).toUpperCase() + key.slice(1)
  }

  return [...ordered, key].join('+')
}

export function isReservedShortcut(binding: string): boolean {
  const normalized = normalizeChord(binding)
  return RESERVED_SHORTCUTS.some((r) => normalizeChord(r) === normalized)
}

/** Fill missing keys from defaults (older persisted settings). */
export function mergeWithDefaults(partial?: Partial<KeyboardShortcuts> | null): KeyboardShortcuts {
  return { ...DEFAULT_SHORTCUTS, ...(partial || {}) }
}

export interface ShortcutConflict {
  actionId: ShortcutActionId
  label: string
  binding: string
}

/** Find other actions that already use this chord. */
export function findConflicts(
  shortcuts: KeyboardShortcuts,
  actionId: ShortcutActionId,
  binding: string
): ShortcutConflict[] {
  const target = normalizeChord(binding)
  if (!target) return []

  const conflicts: ShortcutConflict[] = []
  for (const meta of SHORTCUT_ACTIONS) {
    if (meta.id === actionId) continue
    if (normalizeChord(shortcuts[meta.id]) === target) {
      conflicts.push({
        actionId: meta.id,
        label: meta.label,
        binding: shortcuts[meta.id]
      })
    }
  }
  return conflicts
}

/** 1-based slide index for jumpSlideN actions; null if not a jump action. */
export function jumpSlideIndex(actionId: ShortcutActionId): number | null {
  const match = /^jumpSlide([1-9])$/.exec(actionId)
  if (!match) return null
  return Number(match[1])
}

/** Clamp 1-based jump to a valid 0-based index, or null if out of range. */
export function resolveJumpSlideIndex(oneBased: number, slideCount: number): number | null {
  if (slideCount <= 0) return null
  if (oneBased < 1 || oneBased > 9) return null
  if (oneBased > slideCount) return null
  return oneBased - 1
}

export function matchShortcut(
  e: {
    key: string
    code: string
    ctrlKey: boolean
    metaKey: boolean
    altKey: boolean
    shiftKey: boolean
  },
  binding: string
): boolean {
  const normalized = normalizeChord(binding)
  if (!normalized) return false

  const parts = normalized.split('+')
  const baseKey = parts[parts.length - 1]

  const needCtrl = parts.includes('Ctrl')
  const needAlt = parts.includes('Alt')
  const needShift = parts.includes('Shift')

  const hasCtrl = e.ctrlKey || e.metaKey
  const hasAlt = e.altKey
  const hasShift = e.shiftKey

  if (needCtrl !== hasCtrl) return false
  if (needAlt !== hasAlt) return false
  if (needShift !== hasShift) return false

  let eventKey = e.key
  if (eventKey === ' ') eventKey = 'Space'
  if (eventKey === '+') eventKey = 'Plus'

  if (eventKey.toLowerCase() === baseKey.toLowerCase()) return true
  if (e.code.toLowerCase() === baseKey.toLowerCase()) return true

  // Digit keys: key "1" / code "Digit1"
  if (/^[1-9]$/.test(baseKey)) {
    if (e.code === `Digit${baseKey}` || e.code === `Numpad${baseKey}`) return true
  }

  return false
}

export function actionsByCategory(): Record<ShortcutCategory, ShortcutActionMeta[]> {
  const groups: Record<ShortcutCategory, ShortcutActionMeta[]> = {
    navigation: [],
    presentation: [],
    outputs: [],
    application: [],
    workspace: []
  }
  for (const action of SHORTCUT_ACTIONS) {
    groups[action.category].push(action)
  }
  return groups
}
