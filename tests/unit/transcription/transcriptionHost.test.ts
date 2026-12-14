import { join } from 'node:path'
import { AUDIO_SAMPLE_RATE } from '../../../src/shared/audioCapture'
import { defaultTranscriptionConfig } from '../../../src/shared/transcription'
import { getVadPipeline, resetVadPipeline } from '../../../src/main/audio/vadPipeline'
import {
  TranscriptionHost,
  setTranscriptionHostForTests,
  type UtilityChild
} from '../../../src/main/transcription/transcriptionHost'
import { TranscriptionContextStack } from '../../../src/main/transcription/transcriptionContextStack'
import { withMlLock } from '../../../src/main/transcription/mlSerialize'
import {
  createTranscriptionBackend,
  listTranscriptionBackends,
  registerTranscriptionBackend,
  resetTranscriptionBackends
} from '../../../src/main/transcription/backends'
import type { TranscriptionEngine } from '../../../src/shared/transcription'

function pcmTone(ms: number, amplitude = 8000): Int16Array {
  const n = Math.round((ms / 1000) * AUDIO_SAMPLE_RATE)
  return Int16Array.from({ length: n }, () => amplitude)
}

describe('TranscriptionHost', () => {
  afterEach(async () => {
    resetVadPipeline()
    setTranscriptionHostForTests(null)
  })

  it('wires VAD PCM into an in-process engine and emits hypotheses', async () => {
    const host = new TranscriptionHost({
      inProcess: true,
      createEngine: () => {
        const listeners = new Set<(h: never) => void>()
        const engine: TranscriptionEngine = {
          id: 'inject',
          capabilities: { languages: ['en'], contextPrompt: false },
          start: async () => undefined,
          pushAudio: (pcm) => {
            if (pcm.length < 100) return
            for (const cb of listeners) {
              cb({
                text: 'fixture',
                kind: 'partial',
                audioTimeMs: 0,
                wallTimeMs: Date.now(),
                backendId: 'inject'
              } as never)
            }
          },
          onHypothesis: (cb) => {
            listeners.add(cb as never)
            return () => listeners.delete(cb as never)
          },
          stop: async () => {
            listeners.clear()
          }
        }
        return engine
      }
    })
    const texts: string[] = []
    host.onHypothesis((h) => texts.push(h.text))
    await host.start(defaultTranscriptionConfig({ windowMs: 200 }))
    expect(host.getStatus().phase).toBe('running')
    getVadPipeline().configure({ enabled: false })
    getVadPipeline().consumeFrame(pcmTone(300))
    expect(texts).toContain('fixture')
    await host.stop()
    expect(host.getStatus().phase).toBe('idle')
  })

  it('passes pre-gate silence and timing to a continuous provider', async () => {
    const pushAudio = jest.fn()
    const notifySpeechEnd = jest.fn()
    const host = new TranscriptionHost({
      createEngine: () => ({
        id: 'continuous',
        audioInput: 'continuous',
        capabilities: { languages: ['en'], contextPrompt: false },
        start: async () => undefined,
        pushAudio,
        notifySpeechEnd,
        onHypothesis: () => () => undefined,
        stop: async () => undefined
      })
    })
    await host.start()
    try {
      const vad = getVadPipeline()
      vad.consumeFrame(pcmTone(500, 0), 2500)
      expect(pushAudio).toHaveBeenCalledWith(expect.any(Float32Array), {
        audioStartMs: 0,
        capturedStartMs: 2000
      })
      expect(notifySpeechEnd).not.toHaveBeenCalled()
    } finally {
      await host.stop()
    }
  })

  it('updates session context without restarting and no-ops when the engine ignores prompts', async () => {
    const start = jest.fn(async () => undefined)
    const host = new TranscriptionHost({
      inProcess: true,
      contextStack: new TranscriptionContextStack({
        listBookDisplayNames: () => ['John']
      }),
      createEngine: () => ({
        id: 'inject',
        capabilities: { languages: ['en'], contextPrompt: false },
        start,
        pushAudio: () => undefined,
        onHypothesis: () => () => undefined,
        stop: async () => undefined
      })
    })
    await host.start()
    expect(start).toHaveBeenCalledTimes(1)
    await expect(host.updateContext({ mode: 'scripture', session: ['Plan A'] })).resolves.toEqual(
      expect.objectContaining({
        vocabulary: expect.arrayContaining(['John', 'Plan A'])
      })
    )
    await host.updateContext({ session: ['Plan B'] })
    expect(start).toHaveBeenCalledTimes(1)
    expect(host.getContext().vocabulary).toContain('Plan B')
    expect(host.getContext().vocabulary).not.toContain('Plan A')
    await host.updateContext({ recent: ['stale'] })
    expect(host.getContext().previousTranscript).toBe('stale')
    await host.stop()
    expect(host.getContext().previousTranscript).toBeUndefined()
    expect(host.getContext().vocabulary).toContain('Plan B')
  })

  it('forks a utility child on start, kills it on stop, and rejects start errors immediately', async () => {
    const listeners: Record<string, Array<(arg: unknown) => void>> = {
      message: [],
      exit: []
    }
    const child: UtilityChild = {
      postMessage: jest.fn((message) => {
        if (message.type === 'start') {
          queueMicrotask(() => {
            for (const cb of listeners.message) cb({ type: 'ready' })
          })
        }
      }),
      on: (event, listener) => {
        listeners[event]?.push(listener)
      },
      kill: jest.fn()
    }
    const fork = jest.fn(() => child)
    const host = new TranscriptionHost({
      inProcess: false,
      fork,
      utilityModulePath: '/tmp/transcriptionUtility.js'
    })
    await host.start(defaultTranscriptionConfig({ windowMs: 200 }))
    expect(fork).toHaveBeenCalledWith('/tmp/transcriptionUtility.js')
    expect(host.getStatus().phase).toBe('running')
    await host.stop()
    expect(child.kill).toHaveBeenCalled()
    expect(host.getStatus().phase).toBe('idle')

    const failing: UtilityChild = {
      postMessage: jest.fn((message) => {
        if (message.type === 'start') {
          queueMicrotask(() => {
            for (const cb of failListeners.message) {
              cb({ type: 'error', message: 'transformers missing' })
            }
          })
        }
      }),
      on: (event, listener) => {
        failListeners[event]?.push(listener)
      },
      kill: jest.fn()
    }
    const failListeners: Record<string, Array<(arg: unknown) => void>> = {
      message: [],
      exit: []
    }
    const failHost = new TranscriptionHost({
      inProcess: false,
      fork: () => failing,
      utilityModulePath: '/tmp/transcriptionUtility.js'
    })
    await expect(failHost.start(defaultTranscriptionConfig())).rejects.toThrow(
      /transformers missing/
    )
    expect(failHost.getStatus().phase).toBe('error')
  })

  it('holds the main ML lock while the utility reports decode in flight', async () => {
    const listeners: Record<string, Array<(arg: unknown) => void>> = {
      message: [],
      exit: []
    }
    const child: UtilityChild = {
      postMessage: jest.fn((message) => {
        if (message.type === 'start') {
          queueMicrotask(() => {
            for (const cb of listeners.message) cb({ type: 'ready' })
          })
        }
      }),
      on: (event, listener) => {
        listeners[event]?.push(listener)
      },
      kill: jest.fn()
    }
    const host = new TranscriptionHost({
      inProcess: false,
      fork: () => child,
      utilityModulePath: '/tmp/transcriptionUtility.js'
    })
    await host.start(defaultTranscriptionConfig({ windowMs: 200 }))
    for (const cb of listeners.message) cb({ type: 'ml-lock', held: true })
    await new Promise((r) => setTimeout(r, 20))
    expect(child.postMessage).toHaveBeenCalledWith({ type: 'ml-lock-ack' })
    let embeddingsRan = false
    const embed = withMlLock(async () => {
      embeddingsRan = true
    })
    await new Promise((r) => setTimeout(r, 20))
    expect(embeddingsRan).toBe(false)
    for (const cb of listeners.message) cb({ type: 'ml-lock', held: false })
    await embed
    expect(embeddingsRan).toBe(true)
    await host.stop()
  })

  it('does not stay running when stop races with a delayed utility ready', async () => {
    const listeners: Record<string, Array<(arg: unknown) => void>> = {
      message: [],
      exit: []
    }
    const child: UtilityChild = {
      postMessage: jest.fn((message) => {
        if (message.type === 'start') {
          setTimeout(() => {
            for (const cb of listeners.message) cb({ type: 'ready' })
          }, 40)
        }
      }),
      on: (event, listener) => {
        listeners[event]?.push(listener)
      },
      kill: jest.fn()
    }
    const host = new TranscriptionHost({
      inProcess: false,
      fork: () => child,
      utilityModulePath: '/tmp/transcriptionUtility.js'
    })
    const started = host.start(defaultTranscriptionConfig({ windowMs: 200 }))
    await host.stop()
    await started
    expect(host.getStatus().phase).not.toBe('running')
  })

  it('ignores the previous utility exit after a restart', async () => {
    const children: Array<{
      child: UtilityChild
      listeners: Record<string, Array<(arg: unknown) => void>>
    }> = []
    const fork = jest.fn(() => {
      const listeners: Record<string, Array<(arg: unknown) => void>> = {
        message: [],
        exit: []
      }
      const child: UtilityChild = {
        postMessage: jest.fn((message) => {
          if (message.type === 'start') {
            queueMicrotask(() => {
              for (const cb of listeners.message) cb({ type: 'ready' })
            })
          }
        }),
        on: (event, listener) => {
          listeners[event]?.push(listener)
        },
        kill: jest.fn()
      }
      children.push({ child, listeners })
      return child
    })
    const host = new TranscriptionHost({
      inProcess: false,
      fork,
      utilityModulePath: '/tmp/transcriptionUtility.js'
    })
    await host.start(defaultTranscriptionConfig({ windowMs: 200 }))
    const first = children[0]
    await host.stop()
    await host.start(defaultTranscriptionConfig({ windowMs: 200 }))
    const second = children[1]
    expect(host.getStatus().phase).toBe('running')
    for (const cb of first.listeners.exit) cb(undefined)
    expect(host.getStatus().phase).toBe('running')
    expect(second.child.kill).not.toHaveBeenCalled()
    for (const cb of first.listeners.message)
      cb({ type: 'error', message: 'late error from old utility' })
    expect(host.getStatus().phase).toBe('running')
    expect(second.child.kill).not.toHaveBeenCalled()
    await host.stop()
  })

  it('discards the engine buffer on resetSession', async () => {
    const { createMoonshineTranscriptionEngine } =
      await import('../../../src/main/transcription/transcriptionHost')
    const kinds: string[] = []
    const host = new TranscriptionHost({
      inProcess: true,
      createEngine: () => {
        const engine = createMoonshineTranscriptionEngine({
          createAsr: async () => async () => 'should-not-emit'
        })
        engine.onHypothesis((h) => kinds.push(h.kind))
        return engine
      }
    })
    await host.start(
      defaultTranscriptionConfig({
        policy: 'windowed',
        windowMs: 500,
        hopMs: 500,
        minWindowMs: 50
      })
    )
    getVadPipeline().consumeFrame(pcmTone(80))
    host.resetSession()
    await host.stop()
    expect(kinds).toEqual([])
  })
})

describe('transcription backend registry', () => {
  afterEach(() => {
    resetTranscriptionBackends()
  })

  it('registers a second backend without changing IPC channel names', () => {
    registerTranscriptionBackend('moonshine-tiny-transformers', () => {
      throw new Error('unused')
    })
    registerTranscriptionBackend('whisper-cpp-sidecar', () => {
      return {
        id: 'whisper-cpp-sidecar',
        capabilities: { languages: ['en', 'es'], contextPrompt: true },
        start: async () => undefined,
        pushAudio: () => undefined,
        onHypothesis: () => () => undefined,
        stop: async () => undefined
      }
    })
    expect(listTranscriptionBackends()).toEqual(
      expect.arrayContaining(['moonshine-tiny-transformers', 'whisper-cpp-sidecar'])
    )
    expect(createTranscriptionBackend('whisper-cpp-sidecar').id).toBe('whisper-cpp-sidecar')
  })

  it('pauses and resumes VAD PCM forwarding via setCapturePaused', async () => {
    const pushAudio = jest.fn()
    const resetBuffer = jest.fn()
    const host = new TranscriptionHost({
      inProcess: true,
      contextStack: new TranscriptionContextStack({ listBookDisplayNames: () => ['John'] }),
      createEngine: () => ({
        id: 'inject',
        audioInput: 'continuous',
        capabilities: { languages: ['en'], contextPrompt: false },
        start: async () => undefined,
        pushAudio,
        resetBuffer,
        onHypothesis: () => () => undefined,
        stop: async () => undefined
      })
    })
    await host.start()
    const vad = getVadPipeline()
    try {
      const { getTranscriptStabilizer } =
        await import('../../../src/main/transcription/transcriptStabilizer')
      getTranscriptStabilizer().ingest({
        text: 'pending partial',
        kind: 'partial',
        utteranceId: 'u-pause',
        revision: 1,
        audioTimeMs: 0,
        wallTimeMs: 0,
        backendId: 'inject',
        profileId: 'inject',
        hypothesisContract: 'streaming-incremental',
        windowStartMs: 0,
        windowEndMs: 500,
        hopMs: 500
      })
      expect(getTranscriptStabilizer().getSnapshot().display.provisionalTail).toBe(
        'pending partial'
      )

      host.setCapturePaused(true)
      expect(resetBuffer).toHaveBeenCalledTimes(1)
      expect(getTranscriptStabilizer().getSnapshot().display.provisionalTail).toBe('')
      vad.consumeFrame(pcmTone(500, 0), 100)
      expect(pushAudio).not.toHaveBeenCalled()

      host.setCapturePaused(false)
      vad.consumeFrame(pcmTone(500, 0), 120)
      expect(pushAudio).toHaveBeenCalledTimes(1)
    } finally {
      await host.stop()
    }
  })
})

describe('resolveTranscriptionUtilityPath', () => {
  it('preserves the archive package lookup path for transcription workers', async () => {
    const { resolveTranscriptionUtilityPath } =
      await import('../../../src/main/transcription/transcriptionHost')
    const packed = '/tmp/app.asar/out/main'
    expect(resolveTranscriptionUtilityPath(packed)).toBe(join(packed, 'transcriptionUtility.js'))
    expect(resolveTranscriptionUtilityPath('/tmp/out/main')).toMatch(/transcriptionUtility\.js$/)

    const { resolveSecondPassUtilityPath } =
      await import('../../../src/main/transcription/transcriptionHost')
    expect(resolveSecondPassUtilityPath(packed)).toBe(join(packed, 'secondPassUtility.js'))
    expect(resolveSecondPassUtilityPath('/tmp/out/main')).toMatch(/secondPassUtility\.js$/)
  })

  it('spawns and cleans up secondPassUtility with MessageChannelMain for nemotron-en dual-pass (VRS-355)', async () => {
    jest.resetModules()
    const port1 = { start: jest.fn(), close: jest.fn() }
    const port2 = { start: jest.fn(), close: jest.fn() }
    jest.doMock('electron', () => ({
      MessageChannelMain: jest.fn(() => ({ port1, port2 }))
    }))

    const { TranscriptionHost: IsolatedHost } =
      await import('../../../src/main/transcription/transcriptionHost')
    const mainListeners: Record<string, Array<(arg: unknown) => void>> = { message: [], exit: [] }
    const secondListeners: Record<string, Array<(arg: unknown) => void>> = { message: [], exit: [] }
    const mainChild: UtilityChild = {
      postMessage: jest.fn((message) => {
        if (message.type === 'start') {
          queueMicrotask(() => {
            for (const cb of mainListeners.message) cb({ type: 'ready' })
          })
        }
      }),
      on: (ev, fn) => mainListeners[ev]?.push(fn),
      kill: jest.fn()
    }
    const secondChild: UtilityChild = {
      postMessage: jest.fn(),
      on: (ev, fn) => secondListeners[ev]?.push(fn),
      kill: jest.fn()
    }
    const fork = jest.fn((modulePath: string) =>
      modulePath.includes('secondPassUtility') ? secondChild : mainChild
    )

    const host = new IsolatedHost({
      inProcess: false,
      fork,
      utilityModulePath: '/tmp/out/main/transcriptionUtility.js'
    })
    await host.start(
      defaultTranscriptionConfig({
        backendId: 'nemotron-en',
        packDirectory: '/nemotron',
        secondPassPackDirectory: '/parakeet'
      })
    )
    expect(fork).toHaveBeenCalledTimes(2)
    expect(secondChild.postMessage).toHaveBeenCalledWith({ type: 'second-pass-port' }, [port1])
    expect(mainChild.postMessage).toHaveBeenCalledWith({ type: 'second-pass-port' }, [port2])
    expect(secondListeners.message.length).toBeGreaterThan(0)

    await host.stop()
    expect(secondChild.postMessage).toHaveBeenCalledWith({ type: 'stop' })
    expect(secondChild.kill).toHaveBeenCalled()
    jest.dontMock('electron')
  })
})
