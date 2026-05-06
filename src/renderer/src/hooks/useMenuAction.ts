import { useEffect } from 'react'
import { useApi } from './useApi'

/**
 * Hook to listen for menu actions from the main process.
 *
 * @param action - The specific action string to listen for (e.g., 'new-project', 'save-project')
 * @param callback - Function to execute when the action occurs
 */
export function useMenuAction(action: string, callback: () => void): void {
  const api = useApi()

  useEffect(() => {
    // Subscribe to all menu actions
    const unsubscribe = api.app.onMenuAction((receivedAction: string) => {
      if (receivedAction === action) {
        callback()
      }
    })

    // Cleanup subscription on unmount
    return unsubscribe
  }, [api, action, callback])
}
