import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { KeyboardScopeContext } from './KeyboardScopeContext'
import { resolveKeyboardScope, type KeyboardScopeHandlers, type KeyboardScopeId } from './scope'

export const KeyboardScopeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeScope, setActiveScope] = useState<KeyboardScopeId | null>(null)
  const handlersRef = useRef(
    new Map<Element, { id: KeyboardScopeId; handlers: KeyboardScopeHandlers }>()
  )
  const register = useCallback(
    (id: KeyboardScopeId, handlers: KeyboardScopeHandlers, root: Element) => {
      handlersRef.current.set(root, { id, handlers })
      return () => {
        const current = handlersRef.current.get(root)
        if (current?.handlers === handlers) {
          handlersRef.current.delete(root)
        }
      }
    },
    []
  )

  const getHandlers = useCallback((id: KeyboardScopeId) => {
    const active = document.activeElement
    if (active instanceof Element) {
      const scoped = active.closest('[data-kbd-scope]')
      if (scoped) {
        const entry = handlersRef.current.get(scoped)
        if (entry?.id === id) return entry.handlers
      }
    }
    for (const entry of handlersRef.current.values()) {
      if (entry.id === id) return entry.handlers
    }
    return undefined
  }, [])

  useEffect(() => {
    const sync = (target: EventTarget | null): void => {
      setActiveScope(resolveKeyboardScope(target))
    }
    const onFocusIn = (event: FocusEvent): void => {
      sync(event.target)
    }
    document.addEventListener('focusin', onFocusIn, true)
    sync(document.activeElement)
    return () => {
      document.removeEventListener('focusin', onFocusIn, true)
    }
  }, [])

  const value = useMemo(
    () => ({ activeScope, register, getHandlers }),
    [activeScope, register, getHandlers]
  )

  return <KeyboardScopeContext.Provider value={value}>{children}</KeyboardScopeContext.Provider>
}
