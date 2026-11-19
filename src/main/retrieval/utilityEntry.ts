import { parentPort } from 'node:worker_threads'
import { getUtilityParentPort, unwrapUtilityMessage } from '../ml/utilityEntryPort'
import type { EmbeddingEngine } from './embeddingEngine'
import { createTransformersEmbeddingEngine } from './transformersEmbeddingEngine'
import type { EmbeddingHostToUtility, EmbeddingUtilityToHost } from './utilityProtocol'

const port = getUtilityParentPort<EmbeddingHostToUtility, EmbeddingUtilityToHost>(parentPort)
const engines = new Map<string, EmbeddingEngine>()
const loading = new Map<string, Promise<EmbeddingEngine>>()
const modelOptions = new Map<string, { nativeDimension?: number; crossLingual?: boolean }>()

function send(message: EmbeddingUtilityToHost): void {
  port?.postMessage(message)
}

async function ensureEngine(
  modelId: string,
  options?: { nativeDimension?: number; crossLingual?: boolean }
): Promise<EmbeddingEngine> {
  if (options) {
    modelOptions.set(modelId, options)
  }
  const existing = engines.get(modelId)
  if (existing) return existing
  const pending = loading.get(modelId)
  if (pending) return pending

  const resolvedOptions = options ?? modelOptions.get(modelId)
  const createPromise = createTransformersEmbeddingEngine(modelId, resolvedOptions)
    .then((engine) => {
      engines.set(modelId, engine)
      loading.delete(modelId)
      return engine
    })
    .catch((error) => {
      loading.delete(modelId)
      throw error
    })
  loading.set(modelId, createPromise)
  return createPromise
}

async function disposeEngine(modelId: string): Promise<void> {
  const existing = engines.get(modelId)
  engines.delete(modelId)
  loading.delete(modelId)
  modelOptions.delete(modelId)
  await existing?.dispose?.()
}

port?.on('message', (event) => {
  const payload = unwrapUtilityMessage<EmbeddingHostToUtility>(event)
  void handle(payload)
})

async function handle(message: EmbeddingHostToUtility): Promise<void> {
  if (!message || typeof message !== 'object' || !('type' in message)) return
  try {
    if (message.type === 'load') {
      const engine = await ensureEngine(message.modelId, message.options)
      send({
        type: 'loaded',
        requestId: message.requestId,
        modelId: message.modelId,
        nativeDimension: engine.nativeDimension,
        crossLingual: engine.crossLingual
      })
      return
    }
    if (message.type === 'embed') {
      const engine = engines.get(message.modelId) ?? (await ensureEngine(message.modelId))
      const vectors = await engine.embed(message.texts, message.role)
      send({
        type: 'vectors',
        requestId: message.requestId,
        vectors
      })
      return
    }
    if (message.type === 'unload') {
      if (message.modelId) {
        await disposeEngine(message.modelId)
      } else {
        const ids = [...engines.keys()]
        for (const id of ids) {
          await disposeEngine(id)
        }
        loading.clear()
        modelOptions.clear()
      }
      return
    }
    if (message.type === 'stop') {
      const ids = [...engines.keys()]
      for (const id of ids) {
        await disposeEngine(id)
      }
      loading.clear()
      modelOptions.clear()
      send({ type: 'stopped' })
    }
  } catch (error: unknown) {
    send({
      type: 'error',
      requestId: 'requestId' in message ? message.requestId : undefined,
      message: error instanceof Error ? error.message : String(error)
    })
  }
}

export { handle as handleEmbeddingUtilityMessageForTests }
