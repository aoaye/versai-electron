import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildSourceDocument } from '../../../src/shared/structuredGeneration/sourceSpans'
import { LocalStructuredGenerationEngineImpl } from '../../../src/main/structuredGeneration/engine'
import { StructuredGenerationHost } from '../../../src/main/structuredGeneration/host'
import { StructuredGenerationModelManager } from '../../../src/main/structuredGeneration/modelManager'
import { DeterministicStructuredGenerationRuntime } from '../../../src/main/structuredGeneration/runtime/deterministicRuntime'
import { onStructuredGenerationServiceRunStarted } from '../../../src/main/ipc/handlers/structuredGeneration'
import * as structuredGenerationDriver from '../../../src/main/structuredGeneration/driver'

jest.mock('electron', () => ({
  app: { getPath: () => join(tmpdir(), 'versai-vrs-210-ipc') },
  BrowserWindow: { getAllWindows: () => [] }
}))

describe('structuredGeneration IPC integration (VRS-210)', () => {
  let rootDir: string

  beforeEach(async () => {
    structuredGenerationDriver.resetStructuredGenerationForTests()
    rootDir = await mkdtemp(join(tmpdir(), 'versai-vrs-210-ipc-'))
    const modelManager = await StructuredGenerationModelManager.create({
      rootDir,
      createRuntime: () => new DeterministicStructuredGenerationRuntime()
    })
    const engine = new LocalStructuredGenerationEngineImpl({
      modelManager,
      host: new StructuredGenerationHost({ inProcess: true })
    })
    jest
      .spyOn(structuredGenerationDriver, 'getStructuredGenerationEngine')
      .mockResolvedValue(engine)
    structuredGenerationDriver.bindStructuredGenerationEngineForTests(engine)
  })

  afterEach(async () => {
    structuredGenerationDriver.resetStructuredGenerationForTests()
    jest.restoreAllMocks()
    await rm(rootDir, { recursive: true, force: true })
  })

  it('runs registered tasks through the driver without renderer-owned prompts', async () => {
    const document = buildSourceDocument([{ id: 'a1', text: 'Worship the Lord\n' }])
    const result = await structuredGenerationDriver.runStructuredGenerationTask(
      'lyric-formatting',
      { document },
      'background'
    )
    expect(result.ok).toBe(true)
    expect(result.provenance.taskId).toBe('lyric-formatting')
  })

  it('preempts queued authoring when a service run starts', async () => {
    const engine = await structuredGenerationDriver.getStructuredGenerationEngine()
    const document = buildSourceDocument([{ id: 'a1', text: 'Hello\n' }])
    onStructuredGenerationServiceRunStarted()
    const result = await engine.run('lyric-formatting', { document }, { priority: 'interactive' })
    expect(result.ok).toBe(false)
    expect(result.errors.join(' ')).toMatch(/service run/i)
  })
})
