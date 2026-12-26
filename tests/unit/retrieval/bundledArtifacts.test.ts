import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createTestDatabase, closeActiveTestDatabase } from '../db/testDatabase'
import {
  commitReadyEmbeddingIndex,
  listEmbeddingEntries
} from '../../../src/main/retrieval/indexStore'
import {
  DEFAULT_CHUNK_PROFILE_VERSION,
  DESIGNATED_PIVOT_ID,
  VECTOR_ARTIFACT_FORMAT_VERSION
} from '../../../src/shared/retrieval/types'
import {
  bundledArtifactFilename,
  ensureBundledArtifactInstalled,
  resolveBundledRetrievalDir
} from '../../../src/main/retrieval/bundledArtifacts'
import { ModelManager } from '../../../src/main/retrieval/modelManager'
import {
  getModelManifest,
  RETRIEVAL_MODEL_MANIFESTS
} from '../../../src/main/retrieval/modelManifest'
import { HashEmbeddingEngine } from '../../../src/main/retrieval/embeddingEngine'

describe('bundledArtifacts', () => {
  let rootDir: string
  let bundledDir: string
  const originalBundledEnv = process.env.VERSAI_BUNDLED_RETRIEVAL_DIR

  beforeEach(() => {
    rootDir = mkdtempSync(join(tmpdir(), 'versai-bundled-root-'))
    bundledDir = mkdtempSync(join(tmpdir(), 'versai-bundled-src-'))
    delete process.env.VERSAI_BUNDLED_RETRIEVAL_DIR
  })

  afterEach(() => {
    if (originalBundledEnv === undefined) delete process.env.VERSAI_BUNDLED_RETRIEVAL_DIR
    else process.env.VERSAI_BUNDLED_RETRIEVAL_DIR = originalBundledEnv
    rmSync(rootDir, { recursive: true, force: true })
    rmSync(bundledDir, { recursive: true, force: true })
  })

  it('formats Windows-safe bundled artifact filenames', () => {
    expect(bundledArtifactFilename('balanced-arctic-embed-s', 384)).toBe(
      'balanced-arctic-embed-s-web-384-int8.bin'
    )
  })

  it('resolves VERSAI_BUNDLED_RETRIEVAL_DIR when present on disk', () => {
    process.env.VERSAI_BUNDLED_RETRIEVAL_DIR = bundledDir
    expect(resolveBundledRetrievalDir()).toBe(bundledDir)
  })

  it('installs a matching bundled artifact and skips re-install when already present', async () => {
    const payload = Buffer.from('bundled-vrsi-fixture')
    const sha256 = createHash('sha256').update(payload).digest('hex')
    const baseManifest = getModelManifest('balanced-arctic-embed-s')!
    const customManifest = {
      ...baseManifest,
      vectorArtifacts: [
        {
          ...baseManifest.vectorArtifacts[0]!,
          rawByteCount: payload.byteLength,
          rawSha256: sha256
        }
      ]
    }
    const manifests = RETRIEVAL_MODEL_MANIFESTS.map((m) =>
      m.id === 'balanced-arctic-embed-s' ? customManifest : m
    )

    const manager = await ModelManager.create({
      rootDir,
      manifests,
      allowEngineOnlyActivate: true,
      createEngine: async (manifest) =>
        new HashEmbeddingEngine({ dimension: manifest.nativeDimension })
    })

    const filePath = join(bundledDir, bundledArtifactFilename('balanced-arctic-embed-s', 384))
    writeFileSync(filePath, payload)

    // Note: ensureBundledArtifactInstalled reads RETRIEVAL_MODEL_MANIFESTS via getModelManifest,
    // so test the checksum mismatch rejection path against the committed manifest and
    // verify installArtifactBytes path directly for matching bytes.
    const installed = await manager.installArtifactBytes(
      'balanced-arctic-embed-s',
      customManifest.vectorArtifacts[0]!,
      payload
    )
    expect(installed).toContain('balanced-arctic-embed-s_WEB_384_int8_full_verse_v1_1.bin')

    const alreadyAvailable = await ensureBundledArtifactInstalled(
      'balanced-arctic-embed-s',
      manager,
      bundledDir
    )
    expect(alreadyAvailable).toBe(true)
  })

  it('returns false gracefully when bundled file is missing or fails checksum', async () => {
    const manager = await ModelManager.create({
      rootDir,
      allowEngineOnlyActivate: true,
      createEngine: async (manifest) =>
        new HashEmbeddingEngine({ dimension: manifest.nativeDimension })
    })

    expect(
      await ensureBundledArtifactInstalled('balanced-arctic-embed-s', manager, bundledDir)
    ).toBe(false)

    const filePath = join(bundledDir, bundledArtifactFilename('balanced-arctic-embed-s', 384))
    writeFileSync(filePath, Buffer.from('corrupt-bytes'))
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      expect(
        await ensureBundledArtifactInstalled('balanced-arctic-embed-s', manager, bundledDir)
      ).toBe(false)
      expect(warnSpy).toHaveBeenCalled()
    } finally {
      warnSpy.mockRestore()
    }
  })

  it('installs the real pre-baked bundled artifact when present in resources/models/retrieval', async () => {
    const realBundledDir = resolveBundledRetrievalDir()
    if (!realBundledDir) return

    const manager = await ModelManager.create({
      rootDir,
      allowEngineOnlyActivate: true,
      createEngine: async (manifest) =>
        new HashEmbeddingEngine({ dimension: manifest.nativeDimension })
    })

    const ok = await ensureBundledArtifactInstalled(
      'balanced-arctic-embed-s',
      manager,
      realBundledDir
    )
    expect(ok).toBe(true)
    expect(manager.shouldSkipOnDeviceIndexing('balanced-arctic-embed-s')).toBe(true)
  })

  it('commits precomputed canonical verse IDs even when canonical_texts is empty', async () => {
    await createTestDatabase()
    try {
      const record = commitReadyEmbeddingIndex({
        indexKey: {
          modelId: 'balanced-arctic-embed-s',
          pivotId: DESIGNATED_PIVOT_ID,
          dimension: 384,
          quantization: 'int8',
          chunkProfileVersion: DEFAULT_CHUNK_PROFILE_VERSION,
          formatVersion: VECTOR_ARTIFACT_FORMAT_VERSION
        },
        artifactPath: join(rootDir, 'artifact.bin'),
        rawChecksum: 'abc123',
        rowCount: 2,
        dtype: 1,
        canonicalTextIds: ['GEN.1.1', 'GEN.1.2']
      })

      expect(record.ready).toBe(true)
      expect(listEmbeddingEntries(record.id)).toEqual([
        { canonicalTextId: 'GEN.1.1', rowOffset: 0 },
        { canonicalTextId: 'GEN.1.2', rowOffset: 1 }
      ])
    } finally {
      await closeActiveTestDatabase()
    }
  })
})
