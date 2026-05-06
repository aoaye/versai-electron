import Store from 'electron-store'
import { WindowState } from '../shared/types'

let _store: Store<{ windowState: WindowState }> | null = null

function getStore(): Store<{ windowState: WindowState }> {
  if (!_store) {
    _store = new Store<{ windowState: WindowState }>({
      name: 'window-state',
      defaults: {
        windowState: {
          width: 1024,
          height: 768
        }
      }
    })
  }
  return _store
}

export function getStoredWindowState(): WindowState {
  return getStore().get('windowState')
}

export function setStoredWindowState(state: WindowState): void {
  getStore().set('windowState', state)
}

export function resetStore(): void {
  _store = null
}
