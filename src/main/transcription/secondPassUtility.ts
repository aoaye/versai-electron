import { constants, setPriority } from 'node:os'
import { parentPort } from 'node:worker_threads'
import { getUtilityParentPort, unwrapUtilityMessage } from '../ml/utilityEntryPort'
import { ParakeetOfflineDecoder } from './parakeetOfflineDecoder'
import type { SecondPassRequest, SecondPassResponse } from './utilityProtocol'

try {
  setPriority(0, constants.priority.PRIORITY_BELOW_NORMAL)
} catch {
  // Ignore on platforms/sandboxes that restrict process priority adjustment.
}

const MAX_ABORTED_IDS = 256

interface ReplyPort {
  postMessage: (msg: SecondPassResponse) => void
}

interface TransferredPort extends ReplyPort {
  on?: (event: string, listener: (e: unknown) => void) => void
  start?: () => void
  close?: () => void
}

const parent = getUtilityParentPort<
  SecondPassRequest | { type: 'second-pass-port' },
  SecondPassResponse
>(parentPort)

let activePort: ReplyPort | null = parent
let transferredPort: TransferredPort | null = null
let decoder: ParakeetOfflineDecoder | null = null
const abortedIds = new Set<string>()
let activeJob: { id: string; controller: AbortController } | null = null
let queue: Promise<void> = Promise.resolve()

function reply(msg: SecondPassResponse): void {
  activePort?.postMessage(msg)
}

function recordAbortedId(id: string): void {
  abortedIds.add(id)
  while (abortedIds.size > MAX_ABORTED_IDS) {
    const oldest = abortedIds.values().next().value
    if (!oldest) break
    abortedIds.delete(oldest)
  }
}

async function handleRequest(msg: SecondPassRequest): Promise<void> {
  if (msg.type === 'init') {
    if (typeof msg.modelDir !== 'string' || !msg.modelDir) {
      reply({ type: 'ready', initId: msg.initId, available: false })
      return
    }
    const threads =
      typeof msg.numThreads === 'number' && Number.isFinite(msg.numThreads) && msg.numThreads > 0
        ? Math.min(16, Math.round(msg.numThreads))
        : 1
    decoder?.dispose()
    decoder = new ParakeetOfflineDecoder(msg.modelDir, { numThreads: threads })
    reply({ type: 'ready', initId: msg.initId, available: decoder.isAvailable() })
    return
  }

  if (msg.type === 'transcribe') {
    if (typeof msg.id !== 'string' || !msg.id) return
    const { id, sampleRate, samples } = msg
    if (
      abortedIds.has(id) ||
      !decoder?.isAvailable() ||
      typeof sampleRate !== 'number' ||
      !Number.isFinite(sampleRate) ||
      sampleRate <= 0 ||
      !(samples instanceof ArrayBuffer) ||
      samples.byteLength === 0 ||
      samples.byteLength % 4 !== 0
    ) {
      abortedIds.delete(id)
      reply({ type: 'result', id, text: '' })
      return
    }
    const controller = new AbortController()
    activeJob = { id, controller }
    try {
      const pcm = new Float32Array(samples)
      const text = await decoder.transcribe(pcm, sampleRate, controller.signal)
      reply({ type: 'result', id, text: abortedIds.has(id) ? '' : text })
    } catch {
      reply({ type: 'result', id, text: '' })
    } finally {
      if (activeJob?.id === id) activeJob = null
      abortedIds.delete(id)
    }
    return
  }

  if (msg.type === 'stop') {
    activeJob?.controller.abort()
    activeJob = null
    decoder?.dispose()
    decoder = null
    abortedIds.clear()
    reply({ type: 'stopped' })
  }
}

function enqueueMessage(raw: unknown): void {
  const payload = unwrapUtilityMessage<
    SecondPassRequest | { type: 'second-pass-port' } | undefined
  >(raw)
  if (!payload || typeof payload !== 'object' || payload.type === 'second-pass-port') return
  if (payload.type === 'abort') {
    if (typeof payload.id === 'string' && payload.id) {
      if (activeJob?.id === payload.id) {
        activeJob.controller.abort()
      }
      recordAbortedId(payload.id)
    }
    return
  }
  queue = queue.then(
    () => handleRequest(payload),
    () => handleRequest(payload)
  )
}

parent?.on('message', (event) => {
  const raw = event as { ports?: TransferredPort[] }
  const payload = unwrapUtilityMessage<
    SecondPassRequest | { type: 'second-pass-port' } | undefined
  >(event)
  if (payload?.type === 'second-pass-port' && Array.isArray(raw?.ports) && raw.ports[0]) {
    transferredPort?.close?.()
    const port = raw.ports[0]
    transferredPort = port
    activePort = port
    port.on?.('message', enqueueMessage)
    port.on?.('close', () => {
      if (transferredPort === port) {
        transferredPort = null
        activePort = parent
        activeJob?.controller.abort()
        activeJob = null
        decoder?.dispose()
        decoder = null
      }
    })
    port.start?.()
    return
  }
  enqueueMessage(event)
})
