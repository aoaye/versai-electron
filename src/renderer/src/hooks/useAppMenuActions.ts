import { useLayoutEffect, useEffect, useRef } from 'react'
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
  closeDecisionOpen?: boolean
  onCheckUpdates: () => void
  onOpenHelp: () => void
  onOpenSettings: (row?: string) => void
  onNewProject: () => void
  onOpenProject: () => void
  onSaveProject: () => void
}): void {
  const handlersRef = useRef(handlers)

  useLayoutEffect(() => {
    handlersRef.current = handlers
  })

  useEffect(() => {
    const run = (key: Exclude<keyof typeof handlers, 'closeDecisionOpen'>): void => {
      const current = handlersRef.current
      if (!current.closeDecisionOpen) current[key]()
    }
    const unregisterBus = operatorCommandBus.registerHandlers({
      'app.check_updates': () => run('onCheckUpdates'),
      'app.open_help': () => run('onOpenHelp'),
      'app.open_settings': ({ params }) => {
        if (typeof params?.row !== 'string') return run('onOpenSettings')
        const current = handlersRef.current
        if (!current.closeDecisionOpen) current.onOpenSettings(params.row)
      },
      'app.new_project': () => run('onNewProject'),
      'app.open_project': () => run('onOpenProject'),
      'app.save_project': () => run('onSaveProject')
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
