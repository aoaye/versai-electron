export const KEYBOARD_SCOPE_IDS = [
  'text-entry',
  'media-grid',
  'verse-grid',
  'result-list',
  'suggestion-strip',
  'deck-editor',
  'display-template-editor',
  'song-editor',
  'slide-page-carousel'
] as const

export type KeyboardScopeId = (typeof KEYBOARD_SCOPE_IDS)[number]

export type KeyboardScopeHandler = (event: KeyboardEvent) => boolean

export type KeyboardScopeHandlers = Readonly<Record<string, KeyboardScopeHandler>>

const NON_TEXT_INPUT_TYPES = new Set([
  'button',
  'submit',
  'checkbox',
  'radio',
  'file',
  'reset',
  'range',
  'color',
  'hidden',
  'image'
])

export function isKeyboardScopeId(value: string | null): value is KeyboardScopeId {
  return value !== null && (KEYBOARD_SCOPE_IDS as readonly string[]).includes(value)
}

export function isTextEntryTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.closest('[role="dialog"], [aria-modal="true"]') !== null) return true
  if (target.isContentEditable || target.getAttribute('contenteditable') === 'true') return true
  if (target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return true
  if (target.tagName === 'INPUT') {
    const type = (target as HTMLInputElement).type || 'text'
    return !NON_TEXT_INPUT_TYPES.has(type.toLowerCase())
  }
  return false
}

export function resolveKeyboardScope(target: EventTarget | null): KeyboardScopeId | null {
  if (!(target instanceof Element)) return null
  const scoped = target.closest('[data-kbd-scope]')
  const attr = scoped?.getAttribute('data-kbd-scope') ?? null
  if (attr === 'deck-editor' || attr === 'display-template-editor' || attr === 'song-editor') {
    return attr
  }
  if (isTextEntryTarget(target)) return 'text-entry'
  if (isKeyboardScopeId(attr)) return attr
  return null
}

// Media navigation must never move the live slide, including vertical aliases.
export const MEDIA_GRID_SCOPE_HANDLERS = {
  ArrowLeft: () => true,
  ArrowRight: () => true,
  ArrowUp: () => true,
  ArrowDown: () => true,
  Escape: () => true
} as const
