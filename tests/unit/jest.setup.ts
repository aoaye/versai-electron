import type { VersaiAPI } from '../src/shared/types'

declare global {
  var window: Window & typeof globalThis

  interface Window {
    api: VersaiAPI
  }
}

export {}
