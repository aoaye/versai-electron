import { useEffect } from 'react'
import { useKeyboardScopeState } from './KeyboardScopeContext'
import type { KeyboardScopeHandlers, KeyboardScopeId } from './scope'

export interface KeyboardScopeRootProps {
  'data-kbd-scope': KeyboardScopeId
  tabIndex: 0
}

export function useKeyboardScope(
  id: KeyboardScopeId,
  handlers: KeyboardScopeHandlers
): KeyboardScopeRootProps {
  const { register } = useKeyboardScopeState()

  useEffect(() => register(id, handlers), [id, handlers, register])

  return { 'data-kbd-scope': id, tabIndex: 0 }
}
