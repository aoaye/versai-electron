import { createContext, useContext } from 'react'
import type { KeyboardScopeHandlers, KeyboardScopeId } from './scope'

export interface KeyboardScopeContextValue {
  activeScope: KeyboardScopeId | null
  register: (id: KeyboardScopeId, handlers: KeyboardScopeHandlers, root: Element) => () => void
  getHandlers: (id: KeyboardScopeId) => KeyboardScopeHandlers | undefined
}

export const KeyboardScopeContext = createContext<KeyboardScopeContextValue>({
  activeScope: null,
  register: () => () => undefined,
  getHandlers: () => undefined
})

export function useKeyboardScopeState(): KeyboardScopeContextValue {
  return useContext(KeyboardScopeContext)
}
