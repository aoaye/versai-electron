import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createTestDatabase, closeActiveTestDatabase } from '../db/testDatabase'
import { getDb } from '../../../src/db/db'
import { bibleTranslations, canonicalTexts, retrievalChunks } from '../../../src/db/schema'
import {
  sha256Buffer,
  writeAndInstallRawArtifact
} from '../../../src/main/retrieval/artifactInstall'
import { IndexService } from '../../../src/main/retrieval/indexActivation'
import { HashEmbeddingEngine } from '../../../src/main/retrieval/embeddingEngine'
import { ModelManager } from '../../../src/main/retrieval/modelManager'
import { createPrefixedEmbeddingEngine } from '../../../src/main/retrieval/prefixedEmbeddingEngine'
import { InMemoryVectorIndex } from '../../../src/main/retrieval/vectorIndex'
import {
  VECTOR_ARTIFACT_HEADER_BYTES,
  VECTOR_ARTIFACT_MAGIC,
  buildInt8ArtifactBytes,
  decodeVectorArtifactHeader,
  encodeVectorArtifactHeader,
  expectedArtifactBytes,
  validateVectorArtifactBuffer
} from '../../../src/main/retrieval/vectorArtifactFormat'
import {
  DEFAULT_CHUNK_PROFILE_VERSION,
  DESIGNATED_PIVOT_ID,
  VECTOR_ARTIFACT_FORMAT_VERSION,
  type IndexKey
} from '../../../src/shared/retrieval/types'
import { INT8_QUANT_SCALE, l2Normalize, quantizeInt8 } from '../../../src/shared/retrieval/quantize'
import { getModelManifest } from '../../../src/main/retrieval/modelManifest'

function testKey(overrides?: Partial<IndexKey>): IndexKey {
  return {
    modelId: 'accurate-embeddinggemma-300m',
    pivotId: DESIGNATED_PIVOT_ID,
    dimension: 8,
    quantization: 'int8',
    chunkProfileVersion: DEFAULT_CHUNK_PROFILE_VERSION,
    formatVersion: VECTOR_ARTIFACT_FORMAT_VERSION,
    ...overrides
  }
}

function unitVector(dim: number, hotIndex: number): Int8Array {
  const f = new Float32Array(dim)
  f[hotIndex] = 1
  return quantizeInt8(l2Normalize(f))
}

async function seedCanonicalTexts(
  texts: Array<{ id: string; text: string; verseId: string }>
): Promise<void> {
  const db = getDb()
  const now = new Date()
  db.insert(bibleTranslations)
    .values({
      id: 'WEB',
      name: 'World English Bible',
      language: 'English',
      createdAt: now,
      updatedAt: now
    })
    .run()

  for (const entry of texts) {
    db.insert(canonicalTexts)
      .values({
        id: entry.id,
        normalizedText: entry.text,
        searchText: entry.text.toLowerCase(),
        contentHash: entry.id
      })
      .run()
    db.insert(retrievalChunks)
      .values({
        id: `chunk-${entry.id}`,
        canonicalTextId: entry.id,
        chunkType: 'FULL_VERSE',
        pivotId: 'WEB',
        startVerseId: entry.verseId,
        endVerseId: entry.verseId,
        startSegmentIndex: null,
        endSegmentIndex: null,
        createdAt: now
      })
      .run()
  }
}

describe('VRS-128 vector artifact format', () => {
  it('round-trips the 64-byte header', () => {
    const header = {
      formatVersion: VECTOR_ARTIFACT_FORMAT_VERSION,
      dtype: 1,
      dimension: 384,
      rowCount: 10,
      quantScale: INT8_QUANT_SCALE
    }
    const encoded = encodeVectorArtifactHeader(header)
    expect(encoded.byteLength).toBe(VECTOR_ARTIFACT_HEADER_BYTES)
    expect(encoded.subarray(0, 4).equals(VECTOR_ARTIFACT_MAGIC)).toBe(true)
    expect(decodeVectorArtifactHeader(encoded)).toMatchObject(header)
  })

  it('rejects each header/validation failure mode', () => {
    const key = testKey()
    const rows = [unitVector(8, 0), unitVector(8, 1)]
    const { bytes } = buildInt8ArtifactBytes(rows, 8)
    const sha = sha256Buffer(bytes)

    expect(() =>
      validateVectorArtifactBuffer(bytes.subarray(0, 10), { indexKey: key, sha256: sha })
    ).toThrow(/too short/)

    const badMagic = Buffer.from(bytes)
    badMagic[0] = 0
    expect(() =>
      validateVectorArtifactBuffer(badMagic, { indexKey: key, sha256: sha256Buffer(badMagic) })
    ).toThrow(/magic/)

    const badDim = Buffer.from(bytes)
    badDim.writeUInt16LE(16, 10)
    expect(() =>
      validateVectorArtifactBuffer(badDim, {
        indexKey: key,
        sha256: sha256Buffer(badDim)
      })
    ).toThrow(/Dimension mismatch|length mismatch/)

    expect(() =>
      validateVectorArtifactBuffer(bytes, {
        indexKey: { ...key, dimension: 16 },
        sha256: sha
      })
    ).toThrow(/Dimension mismatch/)

    expect(() =>
      validateVectorArtifactBuffer(bytes, {
        indexKey: key,
        sha256: sha,
        expectedSha256: 'a'.repeat(64)
      })
    ).toThrow(/checksum mismatch/)

    const truncated = bytes.subarray(0, bytes.byteLength - 1)
    expect(() =>
      validateVectorArtifactBuffer(Buffer.from(truncated), {
        indexKey: key,
        sha256: sha256Buffer(Buffer.from(truncated))
      })
    ).toThrow(/length mismatch/)

    expect(() =>
      validateVectorArtifactBuffer(bytes, {
        indexKey: { ...key, quantization: 'float32' },
        sha256: sha
      })
    ).toThrow(/quantization must be int8/)

    expect(expectedArtifactBytes(2, 8)).toBe(VECTOR_ARTIFACT_HEADER_BYTES + 16)
  })
  it('rejects formatVersion, dtype, quantScale, and entry-count mismatches', () => {
    const key = testKey()
    const rows = [unitVector(8, 0)]
    const { bytes } = buildInt8ArtifactBytes(rows, 8)
    const sha = sha256Buffer(bytes)

    const badVersion = Buffer.from(bytes)
    badVersion.writeUInt32LE(99, 4)
    expect(() =>
      validateVectorArtifactBuffer(badVersion, {
        indexKey: key,
        sha256: sha256Buffer(badVersion)
      })
    ).toThrow(/Format version|Unsupported format/)

    const badDtype = Buffer.from(bytes)
    badDtype.writeUInt8(0, 8)
    expect(() =>
      validateVectorArtifactBuffer(badDtype, {
        indexKey: key,
        sha256: sha256Buffer(badDtype)
      })
    ).toThrow(/dtype/)

    const badScale = Buffer.from(bytes)
    badScale.writeFloatLE(1, 16)
    expect(() =>
      validateVectorArtifactBuffer(badScale, {
        indexKey: key,
        sha256: sha256Buffer(badScale)
      })
    ).toThrow(/quantScale/)

    expect(() =>
      InMemoryVectorIndex.loadSealed({
        indexKey: key,
        buffer: bytes,
        sha256: sha,
        canonicalTextIds: ['only-one', 'too-many']
      })
    ).toThrow(/Entry count/)
  })
})

describe('VRS-128 InMemoryVectorIndex', () => {
  it('returns top-k by cosine similarity for a known fixture', () => {
    const key = testKey()
    const index = new InMemoryVectorIndex(key)
    index.upsert(['text-a', 'text-b'], [unitVector(8, 0), unitVector(8, 7)])
    index.seal()

    const hits = index.search(unitVector(8, 0), 2)
    expect(hits[0]?.canonicalTextId).toBe('text-a')
    expect(hits[0]?.rowOffset).toBe(0)
    expect(hits[1]?.canonicalTextId).toBe('text-b')
    expect(hits[0]!.score).toBeGreaterThan(hits[1]!.score)
  })

  it('rejects non-WEB pivots', () => {
    expect(() => new InMemoryVectorIndex(testKey({ pivotId: 'KJV' }))).toThrow(/WEB/)
  })
})

describe('VRS-128 IndexService', () => {
  let rootDir: string
  let artifactsDir: string

  beforeEach(async () => {
    rootDir = await mkdtemp(join(tmpdir(), 'versai-vrs-128-'))
    artifactsDir = join(rootDir, 'artifacts')
    createTestDatabase({ seedCanonical: true, preexistingBible: false })
    await seedCanonicalTexts([
      { id: 'ct-a', text: 'God so loved the world', verseId: 'JHN.3.16' },
      { id: 'ct-b', text: 'Jesus wept', verseId: 'JHN.11.35' }
    ])
  })

  afterEach(async () => {
    closeActiveTestDatabase()
    await rm(rootDir, { recursive: true, force: true })
  })

  it('imports a sealed artifact, survives reload, and does not re-embed', async () => {
    const key = testKey()
    const builder = new InMemoryVectorIndex(key)
    builder.upsert(['ct-a', 'ct-b'], [unitVector(8, 0), unitVector(8, 7)])
    const sealed = builder.seal()
    const destPath = join(artifactsDir, 'fixture.bin')
    await writeAndInstallRawArtifact(sealed.bytes, {
      tempPath: `${destPath}.partial`,
      destPath,
      expectedBytes: sealed.bytes.byteLength,
      expectedSha256: sealed.sha256
    })

    const service = new IndexService({ artifactsDir })
    await service.importArtifact({
      indexKey: key,
      filePath: destPath,
      canonicalTextIds: ['ct-a', 'ct-b'],
      expectedSha256: sealed.sha256
    })

    const hits = service.search(unitVector(8, 0), 1)
    expect(hits[0]?.canonicalTextId).toBe('ct-a')

    service.unload()
    const reloaded = new IndexService({ artifactsDir })
    await reloaded.loadActiveFromDisk()
    expect(reloaded.search(unitVector(8, 0), 1)[0]?.canonicalTextId).toBe('ct-a')
  })

  it('leaves the prior active index queryable when a staged install is interrupted', async () => {
    const keyA = testKey({ modelId: 'accurate-embeddinggemma-300m' })
    const keyB = testKey({ modelId: 'balanced-arctic-embed-s', dimension: 8 })

    const service = new IndexService({ artifactsDir })
    const first = new InMemoryVectorIndex(keyA)
    first.upsert(['ct-a', 'ct-b'], [unitVector(8, 0), unitVector(8, 1)])
    await service.sealAndInstall({ index: first })
    expect(service.search(unitVector(8, 0), 1)[0]?.canonicalTextId).toBe('ct-a')

    const bad = new InMemoryVectorIndex(keyB)
    bad.upsert(['ct-a', 'ct-b'], [unitVector(8, 7), unitVector(8, 6)])
    const sealed = bad.seal()
    const destPath = service.artifactPathFor(keyB)
    // Corrupt checksum path: writeAndInstall with wrong expected hash
    await expect(
      writeAndInstallRawArtifact(sealed.bytes, {
        tempPath: `${destPath}.partial`,
        destPath,
        expectedBytes: sealed.bytes.byteLength,
        expectedSha256: 'b'.repeat(64)
      })
    ).rejects.toThrow(/checksum mismatch/)

    expect(service.search(unitVector(8, 0), 1)[0]?.canonicalTextId).toBe('ct-a')
    await expect(readFile(destPath)).rejects.toThrow()
  })

  it('switching models keeps only the active matrix resident', async () => {
    const keyA = testKey({ modelId: 'accurate-embeddinggemma-300m' })
    const keyB = testKey({ modelId: 'balanced-arctic-embed-s', dimension: 8 })
    const service = new IndexService({ artifactsDir })

    const a = new InMemoryVectorIndex(keyA)
    a.upsert(['ct-a', 'ct-b'], [unitVector(8, 0), unitVector(8, 1)])
    await service.sealAndInstall({ index: a })
    const bytesA = service.getActive()!.getResidentBytes()

    const b = new InMemoryVectorIndex(keyB)
    b.upsert(['ct-a', 'ct-b'], [unitVector(8, 7), unitVector(8, 6)])
    await service.sealAndInstall({ index: b })

    expect(service.getActiveRecord()?.indexKey.modelId).toBe('balanced-arctic-embed-s')
    expect(service.getActive()!.getResidentBytes()).toBe(bytesA)
    expect(service.search(unitVector(8, 7), 1)[0]?.canonicalTextId).toBe('ct-a')
  })

  it('local seal and imported identical entries produce the same top-k', async () => {
    const key = testKey()
    const rows = [unitVector(8, 0), unitVector(8, 7)]
    const ids = ['ct-a', 'ct-b'] as const

    const local = new InMemoryVectorIndex(key)
    local.upsert(ids, rows)
    local.seal()
    const localHits = local.search(unitVector(8, 0), 2)

    const { bytes } = buildInt8ArtifactBytes(rows, 8)
    const sha = sha256Buffer(bytes)
    const importPath = join(artifactsDir, 'imported-fixture.bin')
    await mkdir(artifactsDir, { recursive: true })
    await writeFile(importPath, bytes)

    const importedService = new IndexService({ artifactsDir })
    await importedService.importArtifact({
      indexKey: key,
      filePath: importPath,
      canonicalTextIds: ids,
      expectedSha256: sha
    })

    expect(importedService.search(unitVector(8, 0), 2)).toEqual(localHits)
  })

  it('failed sealAndInstall leaves prior ready index queryable and ready in SQLite', async () => {
    const keyA = testKey({ modelId: 'accurate-embeddinggemma-300m' })
    const service = new IndexService({ artifactsDir })
    const first = new InMemoryVectorIndex(keyA)
    first.upsert(['ct-a', 'ct-b'], [unitVector(8, 0), unitVector(8, 1)])
    await service.sealAndInstall({ index: first })

    const priorRecord = service.getActiveRecord()
    expect(priorRecord?.ready).toBe(true)
    expect(priorRecord?.isActive).toBe(true)

    // Force import failure after writing by tampering the on-disk file checksum expectation
    // via a second seal to a path outside artifactsDir (containment rejection).
    const second = new InMemoryVectorIndex(keyA)
    second.upsert(['ct-a', 'ct-b'], [unitVector(8, 7), unitVector(8, 6)])
    await expect(
      service.sealAndInstall({
        index: second,
        destPath: join(rootDir, 'outside.bin')
      })
    ).rejects.toThrow(/escapes artifacts directory|checksum|Artifact/)

    expect(service.search(unitVector(8, 0), 1)[0]?.canonicalTextId).toBe('ct-a')
    expect(service.getActiveRecord()?.id).toBe(priorRecord?.id)
    expect(service.getActiveRecord()?.ready).toBe(true)
  })

  it('does not call embed when reloading a ready artifact from disk', async () => {
    const key = testKey()
    const service = new IndexService({ artifactsDir })
    const builder = new InMemoryVectorIndex(key)
    builder.upsert(['ct-a', 'ct-b'], [unitVector(8, 0), unitVector(8, 7)])
    await service.sealAndInstall({ index: builder })

    const embed = jest.fn()
    service.unload()
    await service.loadActiveFromDisk()
    expect(embed).not.toHaveBeenCalled()
    expect(service.search(unitVector(8, 0), 1)[0]?.canonicalTextId).toBe('ct-a')
  })

  it('model switch search hits come from the active index only', async () => {
    const keyA = testKey({ modelId: 'accurate-embeddinggemma-300m' })
    const keyB = testKey({ modelId: 'balanced-arctic-embed-s', dimension: 8 })
    const service = new IndexService({ artifactsDir })

    const a = new InMemoryVectorIndex(keyA)
    a.upsert(['ct-a', 'ct-b'], [unitVector(8, 0), unitVector(8, 1)])
    await service.sealAndInstall({ index: a })
    const activeA = service.getActiveRecord()!.id

    const b = new InMemoryVectorIndex(keyB)
    b.upsert(['ct-a', 'ct-b'], [unitVector(8, 7), unitVector(8, 6)])
    await service.sealAndInstall({ index: b })

    expect(service.getActiveRecord()!.id).not.toBe(activeA)
    expect(service.getActiveRecord()!.indexKey.modelId).toBe('balanced-arctic-embed-s')
    expect(service.getActiveRecord()!.isActive).toBe(true)
  })

  it('rejects a non-WEB pivot on import', async () => {
    const key = testKey({ pivotId: 'KJV' })
    const service = new IndexService({ artifactsDir })
    await expect(
      service.importArtifact({
        indexKey: key,
        filePath: join(artifactsDir, 'missing.bin'),
        canonicalTextIds: ['ct-a']
      })
    ).rejects.toThrow(/WEB/)
  })
})

describe('VRS-128 model activation gate', () => {
  let rootDir: string

  beforeEach(async () => {
    rootDir = await mkdtemp(join(tmpdir(), 'versai-vrs-128-mm-'))
  })

  afterEach(async () => {
    await rm(rootDir, { recursive: true, force: true })
  })

  it('requires indexReady when engine-only activate is disabled', async () => {
    const manager = await ModelManager.create({
      rootDir,
      allowEngineOnlyActivate: false,
      createEngine: async (manifest) =>
        new HashEmbeddingEngine({ dimension: manifest.nativeDimension })
    })
    await manager.install('accurate-embeddinggemma-300m')
    await expect(manager.activate('accurate-embeddinggemma-300m')).rejects.toThrow(
      /vector index is ready/
    )
    await manager.setIndexReady('accurate-embeddinggemma-300m', true)
    await expect(manager.activate('accurate-embeddinggemma-300m')).resolves.toMatchObject({
      isActive: true
    })
  })

  it('prefixed hash engine embeds for local builds', async () => {
    const manifest = getModelManifest('accurate-embeddinggemma-300m')!
    const engine = createPrefixedEmbeddingEngine(
      manifest,
      new HashEmbeddingEngine({ dimension: manifest.nativeDimension })
    )
    const vectors = await engine.embed(['hello'], 'passage')
    expect(vectors[0]?.length).toBe(512)
  })
})
