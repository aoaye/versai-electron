import { VersaiAPI } from '../shared/types'

declare global {
  interface Window {
    electron: {
      process: { versions: Pick<NodeJS.ProcessVersions, 'electron' | 'chrome' | 'node'> }
    }
    api: VersaiAPI
  }
}
