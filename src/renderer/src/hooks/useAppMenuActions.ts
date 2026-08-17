import { useEffect, useRef } from 'react'

export function useAppMenuActions(handlers: {
  onOpenSettings: () => void
  onNewProject: () => void
  onOpenProject: () => void
  onSaveProject: () => void
}): void {
  const handlersRef = useRef(handlers)

  useEffect(() => {
    handlersRef.current = handlers
  })

  useEffect(() => {
    const unsubscribe = window.api.app.onMenuAction((action) => {
      if (action === 'open-settings') {
        handlersRef.current.onOpenSettings()
      } else if (action === 'new-project') {
        handlersRef.current.onNewProject()
      } else if (action === 'open-project') {
        handlersRef.current.onOpenProject()
      } else if (action === 'save-project') {
        handlersRef.current.onSaveProject()
      }
    })

    return () => {
      unsubscribe()
    }
  }, [])
}
