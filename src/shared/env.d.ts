/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_ENABLE_AI: string
  readonly VITE_PREMIUM_FEATURES: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
