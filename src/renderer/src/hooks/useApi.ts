import { VersaiAPI } from '../../../shared/types'

/**
 * Convenience hook to access the Versai API exposed via the preload bridge.
 */
export function useApi(): VersaiAPI {
  return window.api
}
