import { ElectronAPI } from '@electron-toolkit/preload'
import { VersaiAPI } from '../shared/types'

declare global {
  interface Window {
    electron: ElectronAPI
    api: VersaiAPI
  }
}
