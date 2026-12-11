import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { applyEmbeddingPrefix } from '../../../src/shared/retrieval/prefixes'
import { maybeTruncate } from '../../../src/main/retrieval/embeddingEngine'
import { HashEmbeddingEngine } from '../../../src/main/retrieval/embeddingEngine'
import {
  writeAndInstallRawArtifact,
  sha256Buffer
} from '../../../src/main/retrieval/artifactInstall'
import { createPrefixedEmbeddingEngine } from '../../../src/main/retrieval/prefixedEmbeddingEngine'
import {
  getModelManifest,
  RETRIEVAL_MODEL_MANIFESTS,
  validateManifest
} from '../../../src/main/retrieval/modelManifest'
import { ModelManager } from '../../../src/main/retrieval/modelManager'
import type { VectorArtifactDescriptor } from '../../../src/shared/retrieval/types'

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex')
}

describe('VRS-127 model manager and embedding runtime', () => {
  let rootDir: string

  beforeEach(async () => {
    rootDir = await mkdtemp(join(tmpdir(), 'versai-vrs-127-'))
  })

  afterEach(async () => {
    await rm(rootDir, { recursive: true, force: true })
  })

  it('applies Fast none, Balanced BGE, and Accurate Gemma prefixes by role', async () => {
    const fast = getModelManifest('fast-minilm-l6-v2')!
    const balanced = getModelManifest('balanced-bge-small-en')!
    const accurate = getModelManifest('accurate-embeddinggemma-300m')!

    expect(applyEmbeddingPrefix('Hello', 'query', fast.queryPrefix)).toBe('Hello')
    expect(applyEmbeddingPrefix('Hello', 'passage', fast.documentPrefix)).toBe('Hello')

    expect(applyEmbeddingPrefix('Hello', 'query', balanced.queryPrefix)).toBe(
      'Represent this sentence for searching relevant passages: Hello'
    )
    expect(applyEmbeddingPrefix('Hello', 'passage', balanced.documentPrefix)).toBe('Hello')

    expect(applyEmbeddingPrefix('Hello', 'query', accurate.queryPrefix)).toBe(
      'task: search result | query: Hello'
    )
    expect(applyEmbeddingPrefix('Hello', 'passage', accurate.documentPrefix)).toBe(
      'title: none | text: Hello'
    )
  })

  it('truncates Gemma MRL 768→512 then L2-renormalizes', () => {
    const vector = new Float32Array(768)
    vector[0] = 3
    vector[1] = 4
    const truncated = maybeTruncate(vector, 512)
    expect(truncated.length).toBe(512)
    const norm = Math.hypot(...truncated)
    expect(norm).toBeCloseTo(1, 5)
  })

  it('validates committed manifests', () => {
    expect(RETRIEVAL_MODEL_MANIFESTS).toHaveLength(3)
    for (const manifest of RETRIEVAL_MODEL_MANIFESTS) {
      expect(() => validateManifest(manifest)).not.toThrow()
    }
  })

  it('installs and activates a tier with a hash engine (atomic epoch)', async () => {
    const events: string[] = []
    const manager = await ModelManager.create({
      rootDir,
      allowEngineOnlyActivate: true,
      createEngine: async (manifest) =>
        new HashEmbeddingEngine({ dimension: manifest.nativeDimension }),
      onProgress: (event) => events.push(`${event.phase}:${event.modelId}`)
    })

    await manager.install('fast-minilm-l6-v2')
    const status = await manager.activate('fast-minilm-l6-v2')
    expect(status.isActive).toBe(true)
    expect(status.phase).toBe('active')
    expect(manager.getActiveEngine()?.appliesPrefixes).toBe(true)
    expect(manager.getEngineEpoch()).toBe(1)
    expect(events).toContain('installed:fast-minilm-l6-v2')
    expect(events.some((e) => e.startsWith('downloading:'))).toBe(false)

    const result = await manager.embedWithActive(['God so loved the world'], 'query')
    expect(result.modelId).toBe('fast-minilm-l6-v2')
    expect(result.vectors[0]?.length).toBe(384)
  })

  it('reuses exact query embeddings and separates query and passage roles', async () => {
    const manager = await ModelManager.create({
      rootDir,
      allowEngineOnlyActivate: true,
      createEngine: async (manifest) =>
        new HashEmbeddingEngine({ dimension: manifest.nativeDimension })
    })
    await manager.install('fast-minilm-l6-v2')
    await manager.activate('fast-minilm-l6-v2')
    const original = await manager.embedWithActive(['sing with joy'], 'query')
    const expected = original.vectors[0]!.slice()
    original.vectors[0]!.fill(0)
    await manager.embedWithActive(['sing with joy'], 'passage')
    const reused = await manager.embedWithActive(['sing with joy'], 'query')
    expect(reused.vectors[0]).toEqual(expected)
    expect(manager.getQueryCacheStats()).toEqual({ hits: 1, misses: 1 })
  })

  it('prefixed engine owns BGE query prefixes', async () => {
    const manifest = getModelManifest('balanced-bge-small-en')!
    const seen: string[] = []
    const base = {
      id: 'spy',
      nativeDimension: 384,
      crossLingual: false,
      appliesPrefixes: false,
      async embed(texts: readonly string[]) {
        seen.push(...texts)
        return texts.map(() => {
          const v = new Float32Array(384)
          v[0] = 1
          return v
        })
      }
    }
    const engine = createPrefixedEmbeddingEngine(manifest, base)
    await engine.embed(['peace'], 'query')
    await engine.embed(['peace'], 'passage')
    expect(seen[0]).toBe('Represent this sentence for searching relevant passages: peace')
    expect(seen[1]).toBe('peace')
  })

  it('leaves the active model untouched when an artifact checksum fails', async () => {
    const manager = await ModelManager.create({
      rootDir,
      allowEngineOnlyActivate: true,
      createEngine: async (manifest) =>
        new HashEmbeddingEngine({ dimension: manifest.nativeDimension })
    })

    await manager.install('fast-minilm-l6-v2')
    await manager.activate('fast-minilm-l6-v2')
    const epochBefore = manager.getEngineEpoch()
    const activeBefore = manager.list().activeModelId

    const artifact = getModelManifest('balanced-bge-small-en')!.vectorArtifacts[0]!
    const badBytes = Buffer.from('not-the-artifact')
    await expect(
      manager.installArtifactBytes('balanced-bge-small-en', artifact, badBytes)
    ).rejects.toThrow(/size mismatch|checksum mismatch/)

    expect(manager.list().activeModelId).toBe(activeBefore)
    expect(manager.getEngineEpoch()).toBe(epochBefore)
    expect(manager.hasPrecomputedArtifact('balanced-bge-small-en')).toBe(false)
  })

  it('installs a verified raw artifact and reports skip-on-device indexing', async () => {
    const manager = await ModelManager.create({
      rootDir,
      allowEngineOnlyActivate: true,
      createEngine: async (manifest) =>
        new HashEmbeddingEngine({ dimension: manifest.nativeDimension })
    })

    const bytes = Buffer.from('raw-matrix-fixture-bytes!!')
    const artifact: VectorArtifactDescriptor = {
      ...getModelManifest('fast-minilm-l6-v2')!.vectorArtifacts[0]!,
      rawByteCount: bytes.byteLength,
      rawSha256: sha256(bytes)
    }

    const path = await manager.installArtifactBytes('fast-minilm-l6-v2', artifact, bytes)
    const onDisk = await readFile(path)
    expect(Buffer.compare(onDisk, bytes)).toBe(0)
    expect(manager.shouldSkipOnDeviceIndexing('fast-minilm-l6-v2')).toBe(true)
    expect(manager.getInstalledArtifactPath(artifact.indexKey)).toBe(path)
  })

  it('does not move the active pointer when a staged install is interrupted before rename', async () => {
    const destPath = join(rootDir, 'artifacts', 'interrupted.bin')
    const tempPath = `${destPath}.partial`
    const bytes = Buffer.from('complete-raw-bytes')
    // Write temp then "crash" by verifying against wrong checksum without rename succeeding
    await expect(
      writeAndInstallRawArtifact(bytes, {
        tempPath,
        destPath,
        expectedBytes: bytes.byteLength,
        expectedSha256: 'a'.repeat(64)
      })
    ).rejects.toThrow(/checksum mismatch/)

    await expect(readFile(destPath)).rejects.toThrow()
  })

  it('completes in-flight embeds on the engine they started with across a switch', async () => {
    let releaseEmbed!: () => void
    const gate = new Promise<void>((resolve) => {
      releaseEmbed = resolve
    })

    let callCount = 0
    const manager = await ModelManager.create({
      rootDir,
      allowEngineOnlyActivate: true,
      createEngine: async (manifest) => ({
        id: manifest.id,
        nativeDimension: manifest.nativeDimension,
        crossLingual: false,
        async embed(texts: readonly string[]) {
          callCount += 1
          if (callCount === 1) {
            await gate
          }
          const v = new Float32Array(manifest.nativeDimension)
          v[0] = callCount
          return texts.map(() => v)
        }
      })
    })

    await manager.install('fast-minilm-l6-v2')
    await manager.activate('fast-minilm-l6-v2')

    const first = manager.embedWithActive(['a'], 'query')
    await manager.install('balanced-bge-small-en')
    const activatePromise = manager.activate('balanced-bge-small-en')
    // Give activate a tick to wait on the switch lock / engine create
    await new Promise((r) => setTimeout(r, 10))
    releaseEmbed()
    const firstResult = await first
    await activatePromise

    expect(firstResult.modelId).toBe('fast-minilm-l6-v2')
    expect(manager.list().activeModelId).toBe('balanced-bge-small-en')
    expect(manager.getEngineEpoch()).toBe(2)
  })

  it('sha256 helper matches install verification', () => {
    const buf = Buffer.from('abc')
    expect(sha256Buffer(buf)).toBe(sha256(buf))
  })

  it('requires indexReady when engine-only activate is disabled', async () => {
    const manager = await ModelManager.create({
      rootDir,
      allowEngineOnlyActivate: false,
      createEngine: async (manifest) =>
        new HashEmbeddingEngine({ dimension: manifest.nativeDimension })
    })
    await manager.install('fast-minilm-l6-v2')
    await expect(manager.activate('fast-minilm-l6-v2')).rejects.toThrow(
      /until the vector index is ready/
    )
    await manager.setIndexReady('fast-minilm-l6-v2', true)
    await expect(manager.activate('fast-minilm-l6-v2')).resolves.toMatchObject({ isActive: true })
  })

  it('persists desired tier and indexReady across ModelManager.create', async () => {
    const hashFactory = async (manifest: {
      nativeDimension: number
    }): Promise<HashEmbeddingEngine> =>
      new HashEmbeddingEngine({ dimension: manifest.nativeDimension })

    const first = await ModelManager.create({
      rootDir,
      allowEngineOnlyActivate: false,
      createEngine: hashFactory
    })
    await first.install('balanced-bge-small-en')
    await first.setDesiredTierAndPersist('balanced')
    await first.setIndexReady('balanced-bge-small-en', true)

    const second = await ModelManager.create({
      rootDir,
      allowEngineOnlyActivate: false,
      createEngine: hashFactory,
      initialState: { desiredTier: 'fast' }
    })
    expect(second.list().desiredTier).toBe('balanced')
    expect(
      second.list().models.find((m) => m.manifest.id === 'balanced-bge-small-en')?.indexReady
    ).toBe(true)
  })

  it('fails closed when the engine factory cannot load Transformers.js', async () => {
    const manager = await ModelManager.create({
      rootDir,
      allowEngineOnlyActivate: true,
      createEngine: async () => {
        throw new Error(
          'Embedding runtime unavailable: @huggingface/transformers is not installed. Install it to activate neural tiers.'
        )
      }
    })
    await manager.install('fast-minilm-l6-v2')
    await expect(manager.activate('fast-minilm-l6-v2')).rejects.toThrow(
      /Embedding runtime unavailable/
    )
    expect(manager.list().activeModelId).toBeNull()
  })
})
