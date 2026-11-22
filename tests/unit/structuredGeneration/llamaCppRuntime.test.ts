import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { LlamaCppStructuredGenerationRuntime } from '../../../src/main/structuredGeneration/runtime/llamaCppRuntime'
import { getTaskJsonSchema } from '../../../src/shared/structuredGeneration/taskJsonSchemas'
import type { StructuredTaskId } from '../../../src/shared/structuredGeneration/types'

describe('LlamaCppStructuredGenerationRuntime (AI-07)', () => {
  let tempDir: string
  let modelPath: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'versai-llamacpp-test-'))
    modelPath = join(tempDir, 'Qwen3-1.7B-Q4_K_M.gguf')
    await writeFile(modelPath, Buffer.from('GGUF-test-weights'))
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  it('throws MODEL_NOT_ACTIVE when GGUF modelPath does not exist', async () => {
    const runtime = new LlamaCppStructuredGenerationRuntime({
      modelId: 'qwen3-1.7b',
      modelPath: join(tempDir, 'missing.gguf')
    })

    await expect(runtime.load()).rejects.toThrow('GGUF model file not found')
  })

  it.each<StructuredTaskId>([
    'lyric-formatting',
    'slide-grouping',
    'anomaly-classification',
    'taxonomy-suggestion'
  ])('creates JSON schema grammar and generates output for %s', async (taskId) => {
    const createGrammarForJsonSchema = jest.fn(async (schema) => ({ schema }))
    const promptFn = jest.fn(async () => JSON.stringify({ ok: true, taskId }))
    const disposeSession = jest.fn()
    const disposeContext = jest.fn(async () => {})
    const disposeModel = jest.fn(async () => {})
    const disposeLlama = jest.fn(async () => {})

    const runtime = new LlamaCppStructuredGenerationRuntime({
      modelId: 'qwen3-1.7b',
      modelPath,
      loadModule: async () => ({
        getLlama: async () => ({
          loadModel: async () => ({
            createContext: async () => ({
              getSequence: () => ({ seq: 1 }),
              dispose: disposeContext
            }),
            dispose: disposeModel
          }),
          createGrammarForJsonSchema,
          dispose: disposeLlama
        }),
        LlamaChatSession: class {
          prompt = promptFn
          dispose = disposeSession
        }
      })
    })

    await runtime.load()
    const rawJson = await runtime.generate({
      taskId,
      prompt: { system: 'Return JSON', user: 'Analyze lyrics' },
      input: { document: { hash: 'hash-123' } },
      timeoutMs: 5000,
      maxOutputTokens: 512
    })

    const expectedSchema = getTaskJsonSchema(taskId, 'hash-123')
    expect(createGrammarForJsonSchema).toHaveBeenCalledWith(expectedSchema)
    expect(promptFn).toHaveBeenCalledWith(
      'Analyze lyrics',
      expect.objectContaining({
        grammar: { schema: expectedSchema },
        stopOnAbortSignal: true,
        maxTokens: 512,
        temperature: 0
      })
    )
    expect(JSON.parse(rawJson)).toEqual({ ok: true, taskId })
    expect(disposeSession).toHaveBeenCalledWith({ disposeSequence: true })

    await runtime.unload()
    expect(disposeContext).toHaveBeenCalledTimes(1)
    expect(disposeModel).toHaveBeenCalledTimes(1)
    expect(disposeLlama).toHaveBeenCalledTimes(1)
  })

  it('aborts active prompt on cancel()', async () => {
    const runtime = new LlamaCppStructuredGenerationRuntime({
      modelId: 'qwen3-1.7b',
      modelPath,
      loadModule: async () => ({
        getLlama: async () => ({
          loadModel: async () => ({
            createContext: async () => ({
              getSequence: () => ({}),
              dispose: async () => {}
            }),
            dispose: async () => {}
          }),
          createGrammarForJsonSchema: async () => ({})
        }),
        LlamaChatSession: class {
          prompt = (_user: string, opts?: { signal?: AbortSignal }): Promise<string> =>
            new Promise<string>((_resolve, reject) => {
              opts?.signal?.addEventListener('abort', () => reject(new Error('aborted')), {
                once: true
              })
            })
        }
      })
    })

    await runtime.load()
    const runPromise = runtime.generate({
      taskId: 'lyric-formatting',
      prompt: { system: 'Return JSON', user: 'Test' },
      input: {},
      timeoutMs: 5000
    })

    await new Promise((r) => setTimeout(r, 10))
    await runtime.cancel()
    await expect(runPromise).rejects.toThrow('Run cancelled')
    await runtime.unload()
  })
})
