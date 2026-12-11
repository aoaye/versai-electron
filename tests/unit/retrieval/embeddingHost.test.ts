import { join } from 'node:path'
import {
  EmbeddingHost,
  resolveEmbeddingUtilityPath
} from '../../../src/main/retrieval/embeddingHost'
import type { UtilityChild } from '../../../src/main/ml/utilityProcessHost'
import type {
  EmbeddingHostToUtility,
  EmbeddingUtilityToHost
} from '../../../src/main/retrieval/utilityProtocol'

function createFakeChild(
  onMessage: (msg: EmbeddingHostToUtility, emit: (payload: EmbeddingUtilityToHost) => void) => void
): {
  child: UtilityChild<EmbeddingHostToUtility>
  emitExit: () => void
  emitMessage: (payload: EmbeddingUtilityToHost) => void
} {
  const listeners: {
    message: Array<(arg: unknown) => void>
    exit: Array<(arg: unknown) => void>
    error: Array<(arg: unknown) => void>
  } = { message: [], exit: [], error: [] }

  const emitMessage = (payload: EmbeddingUtilityToHost): void => {
    for (const cb of listeners.message) cb(payload)
  }
  const emitExit = (): void => {
    for (const cb of listeners.exit) cb(undefined)
  }

  const child: UtilityChild<EmbeddingHostToUtility> = {
    postMessage: jest.fn((msg: EmbeddingHostToUtility) => {
      onMessage(msg, emitMessage)
    }),
    on: (event, listener) => {
      listeners[event].push(listener)
    },
    kill: jest.fn()
  }

  return { child, emitExit, emitMessage }
}

describe('EmbeddingHost (CLN-13)', () => {
  it('preserves the archive package lookup path for embedding workers', () => {
    const packed = '/app/resources/app.asar/out/main'
    expect(resolveEmbeddingUtilityPath(packed)).toBe(join(packed, 'embeddingUtility.js'))
    expect(resolveEmbeddingUtilityPath('/tmp/out/main')).toMatch(/embeddingUtility\.js$/)
  })

  it('loads model and embeds in 32-item batches in a forked utility child', async () => {
    const sentBatches: number[] = []
    const fake = createFakeChild((msg, emit) => {
      if (msg.type === 'load') {
        queueMicrotask(() =>
          emit({
            type: 'loaded',
            requestId: msg.requestId,
            modelId: msg.modelId,
            nativeDimension: 384,
            crossLingual: false
          })
        )
      } else if (msg.type === 'embed') {
        sentBatches.push(msg.texts.length)
        queueMicrotask(() =>
          emit({
            type: 'vectors',
            requestId: msg.requestId,
            vectors: msg.texts.map((_, idx) => new Float32Array([idx + 1, 0, 0, 0]))
          })
        )
      }
    })

    const fork = jest.fn(() => fake.child)
    const host = new EmbeddingHost({
      inProcess: false,
      fork,
      utilityModulePath: '/tmp/embeddingUtility.js'
    })

    const engine = await host.createEngine('Xenova/all-MiniLM-L6-v2')
    expect(fork).toHaveBeenCalledWith('/tmp/embeddingUtility.js')
    expect(engine.nativeDimension).toBe(384)

    const inputs = Array.from({ length: 70 }, (_, i) => `verse ${i}`)
    const vectors = await engine.embed(inputs, 'passage')
    expect(sentBatches).toEqual([32, 32, 6])
    expect(vectors).toHaveLength(70)
    expect(vectors[0]).toBeInstanceOf(Float32Array)

    await host.dispose()
    expect(fake.child.postMessage).toHaveBeenCalledWith({ type: 'stop' })
    expect(fake.child.kill).toHaveBeenCalled()
  })

  it('rejects in-flight embed when utility exits and respawns on the next call', async () => {
    let instance = 0
    const forks: Array<ReturnType<typeof createFakeChild>> = []

    const fork = jest.fn(() => {
      instance += 1
      const currentInstance = instance
      const created = createFakeChild((msg, emit) => {
        if (msg.type === 'load') {
          queueMicrotask(() =>
            emit({
              type: 'loaded',
              requestId: msg.requestId,
              modelId: msg.modelId,
              nativeDimension: 384,
              crossLingual: false
            })
          )
        } else if (msg.type === 'embed') {
          if (currentInstance === 1) {
            queueMicrotask(() => created.emitExit())
            return
          }
          queueMicrotask(() =>
            emit({
              type: 'vectors',
              requestId: msg.requestId,
              vectors: msg.texts.map(() => new Float32Array([1, 2, 3, 4]))
            })
          )
        }
      })
      forks.push(created)
      return created.child
    })

    const host = new EmbeddingHost({
      inProcess: false,
      fork,
      utilityModulePath: '/tmp/embeddingUtility.js'
    })
    const engine = await host.createEngine('Xenova/all-MiniLM-L6-v2')

    await expect(engine.embed(['first'], 'query')).rejects.toThrow(/exited/)

    const recovered = await engine.embed(['second'], 'query')
    expect(fork).toHaveBeenCalledTimes(2)
    expect(recovered).toHaveLength(1)
    expect(Array.from(recovered[0]!)).toEqual([1, 2, 3, 4])

    await host.dispose()
  })

  it('rejects pending requests on child error event, cleans up postMessage throw, and prevents post-dispose respawn', async () => {
    const fake = createFakeChild((msg, emit) => {
      if (msg.type === 'load') {
        queueMicrotask(() =>
          emit({
            type: 'loaded',
            requestId: msg.requestId,
            modelId: msg.modelId,
            nativeDimension: 384,
            crossLingual: false
          })
        )
      }
    })
    const listeners: Array<(arg: unknown) => void> = []
    const origOn = fake.child.on
    fake.child.on = (event, listener) => {
      if (event === 'error') listeners.push(listener)
      origOn(event, listener)
    }

    const host = new EmbeddingHost({
      inProcess: false,
      fork: () => fake.child,
      utilityModulePath: '/tmp/embeddingUtility.js'
    })
    const engine = await host.createEngine('Xenova/all-MiniLM-L6-v2')

    const errPromise = engine.embed(['hello'], 'query')
    await new Promise((r) => setTimeout(r, 5))
    for (const cb of listeners) cb(new Error('utility fatal'))
    await expect(errPromise).rejects.toThrow(/utility fatal/)

    // Synchronous postMessage failure rejects cleanly and does not leak pending
    ;(fake.child.postMessage as jest.Mock).mockImplementationOnce(() => {
      throw new Error('channel closed')
    })
    await expect(engine.embed(['after-err'], 'query')).rejects.toThrow(/channel closed/)

    await host.dispose()
    await expect(engine.embed(['after-dispose'], 'query')).rejects.toThrow(/disposed/)
    await expect(host.createEngine('Xenova/all-MiniLM-L6-v2')).rejects.toThrow(/disposed/)
  })

  it('deduplicates concurrent respawn loads and sends unloadModel', async () => {
    let loadCalls = 0
    let fake = createFakeChild((msg, emit) => {
      if (msg.type === 'load') {
        loadCalls += 1
        queueMicrotask(() =>
          emit({
            type: 'loaded',
            requestId: msg.requestId,
            modelId: msg.modelId,
            nativeDimension: 384,
            crossLingual: false
          })
        )
      }
    })
    const fork = jest.fn(() => fake.child)
    const host = new EmbeddingHost({
      inProcess: false,
      fork,
      utilityModulePath: '/tmp/embeddingUtility.js'
    })
    const engine = await host.createEngine('Xenova/all-MiniLM-L6-v2')

    // Simulate idle crash, then respawn with 2 concurrent embeds
    fake.emitExit()
    fake = createFakeChild((msg, emit) => {
      if (msg.type === 'load') {
        loadCalls += 1
        setTimeout(() => {
          emit({
            type: 'loaded',
            requestId: msg.requestId,
            modelId: msg.modelId,
            nativeDimension: 384,
            crossLingual: false
          })
        }, 15)
      } else if (msg.type === 'embed') {
        queueMicrotask(() =>
          emit({
            type: 'vectors',
            requestId: msg.requestId,
            vectors: msg.texts.map(() => new Float32Array([9, 9]))
          })
        )
      }
    })

    const [resA, resB] = await Promise.all([
      engine.embed(['a'], 'query'),
      engine.embed(['b'], 'query')
    ])
    expect(loadCalls).toBe(2) // 1 initial + 1 deduplicated respawn load
    expect(resA).toHaveLength(1)
    expect(resB).toHaveLength(1)

    await host.unloadModel('Xenova/all-MiniLM-L6-v2')
    expect(fake.child.postMessage).toHaveBeenCalledWith({
      type: 'unload',
      modelId: 'Xenova/all-MiniLM-L6-v2'
    })
    await host.dispose()
  })

  it('handles load, embed, unload (dispose), stop, and error in utilityEntry handler', async () => {
    const disposeMock = jest.fn().mockResolvedValue(undefined)
    jest.doMock('../../../src/main/retrieval/transformersEmbeddingEngine', () => ({
      EMBEDDING_BATCH_SIZE: 32,
      createTransformersEmbeddingEngine: jest.fn(async (modelId: string) => ({
        id: modelId,
        nativeDimension: 384,
        crossLingual: false,
        appliesPrefixes: false,
        embed: jest.fn(async (texts: readonly string[]) =>
          texts.map(() => new Float32Array([0.5, 0.5]))
        ),
        dispose: disposeMock
      }))
    }))

    const posted: EmbeddingUtilityToHost[] = []
    jest.doMock('../../../src/main/ml/utilityEntryPort', () => ({
      getUtilityParentPort: () => ({
        postMessage: (msg: EmbeddingUtilityToHost) => posted.push(msg),
        on: jest.fn()
      }),
      unwrapUtilityMessage: (e: unknown) => e
    }))

    let handleMessage!: (msg: EmbeddingHostToUtility) => Promise<void>
    await jest.isolateModulesAsync(async () => {
      const mod = await import('../../../src/main/retrieval/utilityEntry')
      handleMessage = mod.handleEmbeddingUtilityMessageForTests
    })

    await handleMessage({ type: 'load', requestId: 'r1', modelId: 'm1' })
    await handleMessage({
      type: 'embed',
      requestId: 'r2',
      modelId: 'm1',
      texts: ['hi'],
      role: 'query'
    })
    await handleMessage({ type: 'unload', modelId: 'm1' })
    await handleMessage({ type: 'stop' })

    expect(disposeMock).toHaveBeenCalledTimes(1)
    expect(posted.map((m) => m.type)).toEqual(['loaded', 'vectors', 'stopped'])

    jest.dontMock('../../../src/main/retrieval/transformersEmbeddingEngine')
    jest.dontMock('../../../src/main/ml/utilityEntryPort')
  })
})
