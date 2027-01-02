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
    const ids = ['line-1', 'line-2', 'line-3', 'line-4']
    const promptFn = jest.fn(async () =>
      JSON.stringify(
        taskId === 'lyric-formatting'
          ? {
              boundaries: ['verse', 'continue', 'slide', 'chorus'],
              warnings: [],
              sourceHash: 'hash-123'
            }
          : { ok: true, taskId }
      )
    )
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
      input: {
        allowedTaxonomyIds: ['love'],
        document: { hash: 'hash-123', atoms: ids.map((id) => ({ id, text: id })) }
      },
      timeoutMs: 5000,
      maxOutputTokens: 512
    })

    const expectedSchema = getTaskJsonSchema(taskId, 'hash-123', ids, ['love'])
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
    if (taskId === 'lyric-formatting') {
      expect(JSON.parse(rawJson)).toEqual({
        sourceHash: 'hash-123',
        warnings: [],
        sections: [
          {
            proposedType: 'verse',
            sourceSpanIds: ids.slice(0, 3),
            slides: [{ sourceSpanIds: ids.slice(0, 2) }, { sourceSpanIds: ['line-3'] }]
          },
          {
            proposedType: 'chorus',
            sourceSpanIds: ['line-4'],
            slides: [{ sourceSpanIds: ['line-4'] }]
          }
        ]
      })
    } else {
      expect(JSON.parse(rawJson)).toEqual({ ok: true, taskId })
    }
    expect(disposeSession).toHaveBeenCalledWith({ disposeSequence: true })

    await runtime.unload()
    expect(disposeContext).toHaveBeenCalledTimes(1)
    expect(disposeModel).toHaveBeenCalledTimes(1)
    expect(disposeLlama).toHaveBeenCalledTimes(1)
  })

  it('runs plain cleanup with the same weights on GPU failure, disposing both sequences', async () => {
    const generateCompletion = jest
      .fn(async () => 'Good morning.')
      .mockRejectedValueOnce(new Error('GPU device lost'))
    const dispose = jest.fn()
    const createGrammarForJsonSchema = jest.fn()
    const loadModel = jest.fn(async () => ({
      createContext: async () => ({ getSequence: () => ({}), dispose: async () => {} }),
      dispose: async () => {}
    }))
    const getLlama = jest.fn(async ({ gpu }: { gpu: 'auto' | false }) => ({
      gpu: gpu === 'auto' ? 'cuda' : (false as const),
      loadModel,
      createGrammarForJsonSchema
    }))
    const runtime = new LlamaCppStructuredGenerationRuntime({
      modelId: 'spokenly-cleanup-1',
      modelPath,
      loadModule: async () => ({
        getLlama,
        LlamaChatSession: class {
          prompt = jest.fn()
        },
        LlamaCompletion: class {
          generateCompletion = generateCompletion
          dispose = dispose
        }
      })
    })
    const request = {
      taskId: 'transcript-display-polish' as const,
      prompt: { system: 'unused', user: 'good\nmorning' },
      input: {},
      timeoutMs: 5000,
      maxOutputTokens: 96
    }
    await expect(
      runtime.generate({ ...request, taskId: 'lyric-formatting' })
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' })
    await expect(runtime.generate(request)).resolves.toBe('Good morning.')
    expect(getLlama.mock.calls).toEqual([[{ gpu: 'auto' }], [{ gpu: false }]])
    expect(loadModel.mock.calls).toEqual([[{ modelPath }], [{ modelPath }]])
    expect(createGrammarForJsonSchema).not.toHaveBeenCalled()
    expect(generateCompletion).toHaveBeenCalledWith(
      'text: good morning\nout:',
      expect.objectContaining({
        temperature: 0,
        repeatPenalty: { penalty: 1.1 },
        maxTokens: 96,
        signal: expect.anything()
      })
    )
    expect(dispose).toHaveBeenCalledTimes(2)
    expect(dispose).toHaveBeenCalledWith({ disposeSequence: true })
    generateCompletion.mockImplementationOnce(async () => {
      await runtime.cancel()
      return 'Partial'
    })
    await expect(runtime.generate(request)).rejects.toMatchObject({ code: 'CANCELLED' })
    expect(dispose).toHaveBeenCalledTimes(3)
    await runtime.unload()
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
            new Promise<string>((resolve) => {
              opts?.signal?.addEventListener('abort', () => resolve('{'), {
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

  it('serializes concurrent generate() calls on a single-sequence context without throwing No sequences left', async () => {
    let inUse = false
    const runtime = new LlamaCppStructuredGenerationRuntime({
      modelId: 'granite-4-micro',
      modelPath,
      loadModule: async () => ({
        getLlama: async () => ({
          loadModel: async () => ({
            createContext: async () => ({
              getSequence: () => {
                if (inUse) throw new Error('No sequences left')
                inUse = true
                return {
                  disposed: false,
                  async dispose() {
                    // Mimic node-llama-cpp async sequence reclamation inside withLock.
                    await new Promise((r) => setTimeout(r, 10))
                    this.disposed = true
                    inUse = false
                  }
                }
              },
              dispose: async () => {}
            }),
            dispose: async () => {}
          }),
          createGrammarForJsonSchema: async () => ({})
        }),
        LlamaChatSession: class {
          prompt = async (user: string): Promise<string> => {
            await new Promise((r) => setTimeout(r, 15))
            return JSON.stringify({ echoed: user })
          }
        }
      })
    })

    await runtime.load()
    const [first, second] = await Promise.all([
      runtime.generate({
        taskId: 'lyric-formatting',
        prompt: { system: 'Return JSON', user: 'First' },
        input: {},
        timeoutMs: 5000
      }),
      runtime.generate({
        taskId: 'lyric-formatting',
        prompt: { system: 'Return JSON', user: 'Second' },
        input: {},
        timeoutMs: 5000
      })
    ])

    expect(JSON.parse(first)).toEqual({ echoed: 'First' })
    expect(JSON.parse(second)).toEqual({ echoed: 'Second' })
    expect(inUse).toBe(false)
    await runtime.unload()
  })
})
