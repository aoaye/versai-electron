import { useLayoutEffect, useRef } from 'react'

export function useUnsavedChangesGuard(dirty: boolean): () => void {
  const approved = useRef(false)
  useLayoutEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent): void => {
      if (approved.current) {
        approved.current = false
        return
      }
      if (dirty) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [dirty])
  return () => {
    approved.current = true
  }
}
