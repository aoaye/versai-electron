import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ModelManager } from '../../../src/main/retrieval/modelManager'
import {
  getEmbeddingHost,
  setEmbeddingHostForTests
} from '../../../src/main/retrieval/embeddingHost'
import {
  MlJobCancelledError,
  resetMlSchedulerForTests,
  scheduleMl
} from '../../../src/main/transcription/mlSerialize'

describe('ModelManager multi-batch embedWithActive & model switch (CLN-13)', () => {
  let rootDir: string

  beforeEach(async () => {
    resetMlSchedulerForTests()
    rootDir = await mkdtemp(join(tmpdir(), 'versai-mm-batch-'))
  })

  afterEach(async () => {
    setEmbeddingHostForTests(null)
    resetMlSchedulerForTests()
    await rm(rootDir, { recursive: true, force: true })
  })

  it('retries asr_priority cancellation during multi-batch embedWithActive and aborts on engineEpoch switch', async () => {
    const manager = await ModelManager.create({
      rootDir,
      allowEngineOnlyActivate: true,
      createEngine: async (manifest) => ({
        id: manifest.id,
        nativeDimension: manifest.nativeDimension,
        crossLingual: manifest.crossLingual,
        appliesPrefixes: false,
        embed: async (texts) =>
          texts.map(() => new Float32Array(manifest.nativeDimension).fill(0.2))
      })
    })
    await manager.install('accurate-embeddinggemma-300m')
    await manager.install('balanced-arctic-embed-s')
    await manager.activate('accurate-embeddinggemma-300m')

    let releaseHold!: () => void
    const hold = scheduleMl(
      { class: 'asr' },
      () =>
        new Promise<void>((resolve) => {
          releaseHold = resolve
        })
    )
    await new Promise((r) => setTimeout(r, 5))

    const inputs = Array.from({ length: 40 }, (_, i) => `line ${i}`)
    const embedPromise = manager.embedWithActive(inputs, 'passage')
    await new Promise((r) => setTimeout(r, 10))

    // Cancel queued first batch with ASR priority
    const secondAsr = scheduleMl({ class: 'asr' }, async () => 'asr-done')
    releaseHold()
    await hold
    await secondAsr

    const result = await embedPromise
    expect(result.vectors).toHaveLength(40)
    expect(result.modelId).toBe('accurate-embeddinggemma-300m')

    // Now test engineEpoch switch cancelling an in-flight multi-batch embed
    let releaseBatch1!: () => void
    let call = 0
    const switchManager = await ModelManager.create({
      rootDir,
      allowEngineOnlyActivate: true,
      createEngine: async (manifest) => ({
        id: manifest.id,
        nativeDimension: manifest.nativeDimension,
        crossLingual: manifest.crossLingual,
        appliesPrefixes: false,
        embed: async (texts) => {
          call += 1
          if (call === 1) {
            await new Promise<void>((resolve) => {
              releaseBatch1 = resolve
            })
          }
          return texts.map(() => new Float32Array(manifest.nativeDimension).fill(0.1))
        }
      })
    })
    await switchManager.install('accurate-embeddinggemma-300m')
    await switchManager.install('balanced-arctic-embed-s')
    await switchManager.activate('accurate-embeddinggemma-300m')

    const unloadSpy = jest.spyOn(getEmbeddingHost(), 'unloadModel').mockResolvedValue(undefined)
    const switchedEmbed = switchManager.embedWithActive(inputs, 'passage')
    while (!releaseBatch1) {
      await new Promise((r) => setTimeout(r, 5))
    }

    const rejection = expect(switchedEmbed).rejects.toBeInstanceOf(MlJobCancelledError)
    const switchPromise = switchManager.activate('balanced-arctic-embed-s')
    releaseBatch1()
    await switchPromise
    await rejection
    expect(unloadSpy).toHaveBeenCalledWith('onnx-community/embeddinggemma-300m-ONNX')
    unloadSpy.mockRestore()
  })
})
