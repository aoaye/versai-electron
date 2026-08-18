import { Worker } from 'node:worker_threads'

/** Approximate VRS-127 embedding inference by occupying a worker with dense math. */
export function startEmbeddingContend(): { stop: () => void } {
  const worker = new Worker(
    `
    const { parentPort } = require('node:worker_threads')
    let x = 0
    const id = setInterval(() => {
      for (let i = 0; i < 3e6; i++) x += Math.sqrt(i)
    }, 4)
    parentPort.on('message', () => {
      clearInterval(id)
      parentPort.postMessage(x)
    })
    `,
    { eval: true }
  )
  return {
    stop: (): void => {
      worker.postMessage('stop')
      void worker.terminate()
    }
  }
}
