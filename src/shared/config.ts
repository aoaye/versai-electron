export type AppEnvironment = 'development' | 'production'

export interface AppPaths {
  /** The directory where user-specific app data is stored */
  userData: string
  /** The directory for temporary files */
  temp: string
  /** The directory where logs are written */
  logs: string
}

export interface FeatureFlags {
  /** Enables advanced AI workflows if turned on */
  enableAI: boolean
  /** Enables premium subscription features */
  premiumFeatures: boolean
}

export interface AppConfig {
  env: AppEnvironment
  paths: AppPaths
  features: FeatureFlags
}
