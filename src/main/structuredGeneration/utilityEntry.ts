import { parentPort } from 'node:worker_threads'
import { createStructuredGenerationRuntime } from './runtime/createRuntime'
import { getStructuredGenerationModelManifest } from './modelManifest'
import type { HostToUtility, UtilityToHost } from './utilityProtocol'
import type { StructuredGenerationRuntimeAdapter } from './runtime/types'

interface ParentPort {
  postMessage: (message: UtilityToHost) => void
  on: (event: 'message', listener: (event: { data: HostToUtility }) => void) => void
}

const port: ParentPort | null =
  (process as NodeJS.Process & { parentPort?: ParentPort }).parentPort ??
  (parentPort as ParentPort | null)

function send(message: UtilityToHost): void {
  port?.postMessage(message)
}

let ackResolve: (() => void) | null = null
let runtimeAdapter: StructuredGenerationRuntimeAdapter = createStructuredGenerationRuntime(
  getStructuredGenerationModelManifest('deterministic-parser')!
)

function waitForMlLockAck(): Promise<void> {
  return new Promise((resolve) => {
    ackResolve = resolve
  })
}

async function withHostMlLock<T>(fn: () => Promise<T>): Promise<T> {
  send({ type: 'ml-lock', held: true })
  await waitForMlLockAck()
  try {
    return await fn()
  } finally {
    send({ type: 'ml-lock', held: false })
  }
}

port?.on('message', (event) => {
  const payload =
    event && typeof event === 'object' && 'data' in event
      ? (event.data as HostToUtility)
      : (event as unknown as HostToUtility)
  void handle(payload)
})

async function handle(message: HostToUtility): Promise<void> {
  try {
    if (message.type === 'ml-lock-ack') {
      ackResolve?.()
      ackResolve = null
      return
    }
    if (message.type === 'load') {
      const manifest = getStructuredGenerationModelManifest(message.modelId)
      if (!manifest) throw new Error(`Unknown model ${message.modelId}`)
      runtimeAdapter = createStructuredGenerationRuntime(manifest)
      await withHostMlLock(async () => {
        await runtimeAdapter.load()
        await runtimeAdapter.warm()
      })
      send({ type: 'ready' })
      return
    }
    if (message.type === 'generate') {
      const rawJson = await withHostMlLock(async () =>
        runtimeAdapter.generate({
          taskId: message.taskId,
          prompt: message.prompt,
          input: message.input,
          timeoutMs: message.timeoutMs
        })
      )
      send({ type: 'result', runId: message.runId, rawJson })
      return
    }
    if (message.type === 'cancel') {
      await runtimeAdapter.cancel()
      return
    }
    if (message.type === 'unload' || message.type === 'stop') {
      await runtimeAdapter.unload()
      if (message.type === 'stop') send({ type: 'ready' })
    }
  } catch (error: unknown) {
    send({
      type: 'error',
      runId: 'type' in message && 'runId' in message ? message.runId : 'load',
      message: error instanceof Error ? error.message : String(error)
    })
  }
}
