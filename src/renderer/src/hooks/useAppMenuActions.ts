import { useEffect, useRef } from 'react'
import { operatorCommandBus, type AppUiCommandId } from '../commands/operatorCommandBus'

const MENU_ACTION_TO_COMMAND: Record<string, AppUiCommandId> = {
  'check-updates': 'app.check_updates',
  'open-help': 'app.open_help',
  'open-settings': 'app.open_settings',
  'new-project': 'app.new_project',
  'open-project': 'app.open_project',
  'save-project': 'app.save_project'
}

export function useAppMenuActions(handlers: {
  onCheckUpdates: () => void
  onOpenHelp: () => void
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
    const unregisterBus = operatorCommandBus.registerHandlers({
      'app.check_updates': () => handlersRef.current.onCheckUpdates(),
      'app.open_help': () => handlersRef.current.onOpenHelp(),
      'app.open_settings': () => handlersRef.current.onOpenSettings(),
      'app.new_project': () => handlersRef.current.onNewProject(),
      'app.open_project': () => handlersRef.current.onOpenProject(),
      'app.save_project': () => handlersRef.current.onSaveProject()
    })

    const unsubscribe = window.api.app.onMenuAction((action) => {
      const commandId = MENU_ACTION_TO_COMMAND[action]
      if (commandId) {
        void operatorCommandBus.dispatch({ commandId, source: 'menu' })
      }
    })

    return () => {
      unsubscribe()
      unregisterBus()
    }
  }, [])
}
