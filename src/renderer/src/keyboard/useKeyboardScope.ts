import { useCallback, useEffect, useState } from 'react'
import { useKeyboardScopeState } from './KeyboardScopeContext'
import type { KeyboardScopeHandlers, KeyboardScopeId } from './scope'

export interface KeyboardScopeRootProps {
  'data-kbd-scope': KeyboardScopeId
  tabIndex: 0
  ref: (node: HTMLElement | null) => void
}

export function useKeyboardScope(
  id: KeyboardScopeId,
  handlers: KeyboardScopeHandlers
): KeyboardScopeRootProps {
  const { register } = useKeyboardScopeState()
  const [node, setNode] = useState<HTMLElement | null>(null)
  const setRef = useCallback((next: HTMLElement | null) => {
    setNode(next)
  }, [])

  useEffect(() => {
    if (!node) return
    return register(id, handlers, node)
  }, [id, handlers, register, node])

  return { 'data-kbd-scope': id, tabIndex: 0, ref: setRef }
}
