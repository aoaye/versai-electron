import type WebSocket from 'ws'

export function waitMessage(ws: WebSocket): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const cleanup = (): void => {
      clearTimeout(timer)
      ws.off('message', onMessage)
      ws.off('error', onError)
    }
    const onMessage = (data: WebSocket.RawData): void => {
      cleanup()
      resolve(JSON.parse(String(data)) as Record<string, unknown>)
    }
    const onError = (err: Error): void => {
      cleanup()
      reject(err)
    }
    const timer = setTimeout(() => onError(new Error('timeout waiting for ws message')), 3000)
    ws.once('message', onMessage)
    ws.once('error', onError)
  })
}
