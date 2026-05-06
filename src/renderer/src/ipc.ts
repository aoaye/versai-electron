export const signalRendererReady = (): void => {
  window.electron.ipcRenderer.send('renderer-ready')
}
