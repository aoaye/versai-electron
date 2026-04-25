import { app } from 'electron'
import { AppConfig, AppEnvironment, FeatureFlags } from '@shared/config'

/**
 * Loads the application configuration based on the current environment.
 * This should only be called from the Main process after the app is ready,
 * or at least after the app instance is available to resolve paths.
 */
export function loadAppConfig(): AppConfig {
  const env: AppEnvironment = app.isPackaged ? 'production' : 'development'

  const features: FeatureFlags = {
    enableAI: import.meta.env.VITE_ENABLE_AI === 'true',
    premiumFeatures: import.meta.env.VITE_PREMIUM_FEATURES === 'true'
  }

  return {
    env,
    paths: {
      userData: app.getPath('userData'),
      temp: app.getPath('temp'),
      logs: app.getPath('logs')
    },
    features
  }
}
