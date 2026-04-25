import { ElectronAPI } from '@electron-toolkit/preload'
import { AppConfig } from '../shared/config'

declare global {
  interface Window {
    electron: ElectronAPI
    api: {
      getConfig: () => Promise<AppConfig>
    }
  }
}
