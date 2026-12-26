import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { buildSourceDocument } from '../../../src/shared/structuredGeneration/sourceSpans'
import { StructuredGenerationError } from '../../../src/shared/structuredGeneration/errors'
import { LocalStructuredGenerationEngineImpl } from '../../../src/main/structuredGeneration/engine'
import { StructuredGenerationGovernor } from '../../../src/main/structuredGeneration/governor'
import { StructuredGenerationHost } from '../../../src/main/structuredGeneration/host'
import { StructuredGenerationModelManager } from '../../../src/main/structuredGeneration/modelManager'
import { DeterministicStructuredGenerationRuntime } from '../../../src/main/structuredGeneration/runtime/deterministicRuntime'

describe('StructuredGenerationGovernor (VRS-210)', () => {
  it('preempts queued interactive work when a service run starts', async () => {
    const governor = new StructuredGenerationGovernor()
    governor.setServiceRunActive(true)
    await expect(
      governor.schedule('run-1', 'interactive', async () => 'done')
    ).rejects.toMatchObject({
      code: 'PREEMPTED'
    })
  })
})

describe('StructuredGenerationModelManager (VRS-210)', () => {
  let rootDir: string

  beforeEach(async () => {
    rootDir = await mkdtemp(join(tmpdir(), 'versai-vrs-210-models-'))
  })

  afterEach(async () => {
    await rm(rootDir, { recursive: true, force: true })
  })

  it('rejects corrupt artifact installs without changing active model', async () => {
    const manager = await StructuredGenerationModelManager.create({
      rootDir,
      createRuntime: () => new DeterministicStructuredGenerationRuntime()
    })
    const before = manager.list().activeModelId
    const bytes = Buffer.from('corrupt-package', 'utf8')
    await expect(
      manager.installArtifactBytes(
        'granite-4.0-h-1b',
        bytes,
        createHash('sha256').update('other').digest('hex')
      )
    ).rejects.toThrow(/checksum mismatch/i)
    expect(manager.list().activeModelId).toBe(before)
  })
})

describe('LocalStructuredGenerationEngine (VRS-210)', () => {
  let rootDir: string

  beforeEach(async () => {
    rootDir = await mkdtemp(join(tmpdir(), 'versai-vrs-210-engine-'))
  })

  afterEach(async () => {
    await rm(rootDir, { recursive: true, force: true })
  })

  async function createEngine(): Promise<LocalStructuredGenerationEngineImpl> {
    const modelManager = await StructuredGenerationModelManager.create({
      rootDir,
      createRuntime: () => new DeterministicStructuredGenerationRuntime()
    })
    return new LocalStructuredGenerationEngineImpl({
      modelManager,
      host: new StructuredGenerationHost({ inProcess: true })
    })
  }

  it('returns applyable proposals only when schema and task validation pass', async () => {
    const engine = await createEngine()
    const atoms = [
      { id: 'a1', text: 'Line one\n' },
      { id: 'a2', text: 'Line two\n' }
    ]
    const document = buildSourceDocument(atoms)
    const result = await engine.run('lyric-formatting', { document }, { priority: 'interactive' })
    expect(result.ok).toBe(true)
    expect(result.output).toBeDefined()
    expect(result.provenance.taskValid).toBe(true)
    expect(result.provenance.sourceHash).toBe(document.hash)
    expect(result.provenance.modelId).toBe('deterministic-parser')
  })

  it('rejects invalid task output without returning applyable data', async () => {
    const engine = await createEngine()
    const host = engine.getHost()
    jest.spyOn(host, 'ensureLoaded').mockResolvedValue(undefined)
    jest
      .spyOn(host, 'generate')
      .mockResolvedValue(
        JSON.stringify({ schemaVersion: 1, sourceHash: 'wrong', taskVersion: '1.0.0' })
      )

    const document = buildSourceDocument([{ id: 'a1', text: 'Hello\n' }])
    const result = await engine.run('lyric-formatting', { document }, { priority: 'interactive' })
    expect(result.ok).toBe(false)
    expect(result.output).toBeUndefined()
    expect(result.provenance.taskValid).toBe(false)
  })

  it('returns structured cancellation errors', async () => {
    const engine = await createEngine()
    const controller = new AbortController()
    controller.abort(new StructuredGenerationError('CANCELLED', 'Run cancelled'))
    const document = buildSourceDocument([{ id: 'a1', text: 'Hello\n' }])
    const result = await engine.run(
      'lyric-formatting',
      { document },
      { priority: 'interactive', signal: controller.signal }
    )
    expect(result.ok).toBe(false)
    expect(result.errors.join(' ')).toMatch(/cancel/i)
  })

  it('returns MODEL_NOT_ACTIVE when the active model is not approved for the task', async () => {
    const engine = await createEngine()
    const document = buildSourceDocument([{ id: 'a1', text: 'Line one\n' }])
    const result = await engine.run('lyric-copyedit', { document }, { priority: 'interactive' })
    expect(result.ok).toBe(false)
    expect(result.errors.join(' ')).toMatch(/not approved/i)
  })
})

describe('StructuredGenerationHost (VRS-210)', () => {
  it('lets the utility acquire the shared inference lock during a scheduled load', async () => {
    let receive: (event: unknown) => void = () => {}
    const host = new StructuredGenerationHost({
      fork: () => ({
        on: (event, listener) => {
          if (event === 'message') receive = listener
        },
        postMessage: (message) => {
          if (message.type === 'load') receive({ type: 'ml-lock', held: true })
          if (message.type === 'ml-lock-ack') {
            receive({ type: 'ml-lock', held: false })
            receive({ type: 'ready' })
          }
        },
        kill: () => {}
      })
    })
    const governor = new StructuredGenerationGovernor()
    try {
      await governor.schedule('editor', 'interactive', () =>
        host.ensureLoaded(
          'qwen3-1.7b',
          'llama-cpp-gguf',
          new DeterministicStructuredGenerationRuntime()
        )
      )
      expect(host.getStatus().phase).toBe('ready')
    } finally {
      await host.unload()
    }
  })

  it('surfaces utility exit as structured host crash errors', async () => {
    const host = new StructuredGenerationHost({
      fork: () => ({
        postMessage: () => undefined,
        on: (event, listener) => {
          if (event === 'exit') listener(1)
        },
        kill: () => undefined
      })
    })

    await expect(
      host.ensureLoaded(
        'qwen3-1.7b',
        'llama-cpp-gguf:qwen3-1.7b',
        new DeterministicStructuredGenerationRuntime()
      )
    ).rejects.toThrow(/utility process exited/i)
  })
})
