import { parentPort } from 'node:worker_threads'
import { DecodeScheduler } from './decodeScheduler'
import { MoonshineTransformersEngine } from './moonshineTransformersEngine'
import type { TranscriptionContext } from '../../shared/transcriptionContext'
import type { HostToUtility, UtilityToHost } from './utilityProtocol'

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

const inner = new MoonshineTransformersEngine()
const decoder = {
  id: inner.id,
  capabilities: inner.capabilities,
  decodeWindow: (pcm: Float32Array) => withHostMlLock(() => inner.decodeWindow(pcm)),
  stop: () => inner.stop(),
  updateContext: (context: TranscriptionContext) => inner.updateContext(context)
}
const scheduler = new DecodeScheduler(decoder, (error) => {
  send({
    type: 'decode-error',
    message: error instanceof Error ? error.message : String(error)
  })
})
scheduler.onHypothesis((hypothesis) => {
  send({ type: 'hypothesis', hypothesis })
})

port?.on('message', (event) => {
  const payload =
    event && typeof event === 'object' && 'data' in event
      ? (event as { data: HostToUtility }).data
      : (event as HostToUtility)
  void handle(payload)
})

async function handle(message: HostToUtility): Promise<void> {
  try {
    if (message.type === 'start') {
      await withHostMlLock(() => inner.start(message.config))
      await scheduler.start(message.config)
      send({ type: 'ready' })
      return
    }
    if (message.type === 'ml-lock-ack') {
      ackResolve?.()
      ackResolve = null
      return
    }
    if (message.type === 'pcm') {
      scheduler.pushAudio(new Float32Array(message.samples))
      return
    }
    if (message.type === 'speech-end') {
      scheduler.notifySpeechEnd()
      return
    }
    if (message.type === 'reset') {
      scheduler.resetBuffer()
      return
    }
    if (message.type === 'update-context') {
      await scheduler.updateContext(message.context)
      return
    }
    if (message.type === 'stop') {
      await scheduler.stop()
      send({ type: 'stopped' })
    }
  } catch (error: unknown) {
    send({
      type: 'error',
      message: error instanceof Error ? error.message : String(error)
    })
  }
}
