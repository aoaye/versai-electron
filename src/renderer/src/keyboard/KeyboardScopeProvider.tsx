import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { KeyboardScopeContext } from './KeyboardScopeContext'
import { resolveKeyboardScope, type KeyboardScopeHandlers, type KeyboardScopeId } from './scope'

export const KeyboardScopeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeScope, setActiveScope] = useState<KeyboardScopeId | null>(null)
  const handlersRef = useRef(new Map<KeyboardScopeId, KeyboardScopeHandlers>())

  const register = useCallback((id: KeyboardScopeId, handlers: KeyboardScopeHandlers) => {
    handlersRef.current.set(id, handlers)
    return () => {
      if (handlersRef.current.get(id) === handlers) {
        handlersRef.current.delete(id)
      }
    }
  }, [])

  const getHandlers = useCallback((id: KeyboardScopeId) => handlersRef.current.get(id), [])

  useEffect(() => {
    const sync = (target: EventTarget | null): void => {
      setActiveScope(resolveKeyboardScope(target))
    }
    const onFocusIn = (event: FocusEvent): void => {
      sync(event.target)
    }
    document.addEventListener('focusin', onFocusIn)
    sync(document.activeElement)
    return () => {
      document.removeEventListener('focusin', onFocusIn)
    }
  }, [])

  const value = useMemo(
    () => ({ activeScope, register, getHandlers }),
    [activeScope, register, getHandlers]
  )

  return <KeyboardScopeContext.Provider value={value}>{children}</KeyboardScopeContext.Provider>
}
