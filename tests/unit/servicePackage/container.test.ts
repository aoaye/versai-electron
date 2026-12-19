import { randomUUID, createHash } from 'node:crypto'
import { mkdtemp, rm, writeFile, symlink, readdir } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { inspectServicePackage, packagePrefix } from '../../../src/main/servicePackage/container'
import {
  serviceManifest,
  packageLimits,
  type ServiceManifest,
  type PortableCue
} from '../../../src/shared/servicePackage'

const bytes = Buffer.alloc(600000, 7)
const sha256 = createHash('sha256').update(bytes).digest('hex')
const minimal: ServiceManifest = {
  format: 'versai-service',
  major: 1,
  minor: 0,
  planId: randomUUID(),
  revisionId: randomUUID(),
  title: 'Service',
  required: ['prepared-slides'],
  cues: [],
  assets: []
}
const cue: PortableCue = {
  id: randomUUID(),
  type: 'song',
  title: 'Opening',
  rights: 'permitted',
  dependencies: [],
  slides: [{ id: randomUUID(), text: 'Opening words', backgroundImage: 'asset:' + sha256 }]
}
const fixture: ServiceManifest = {
  ...minimal,
  required: ['prepared-slides', 'local-media'],
  assets: [{ sha256, bytes: bytes.length, extension: 'png', rights: 'permitted' }],
  cues: [cue, { ...cue, id: randomUUID(), slides: [], filePath: 'asset:' + sha256 }]
}
let dir: string
let file: string
beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'versai-service-'))
  file = path.join(dir, 'sample.versai')
})
afterEach(async () => rm(dir, { recursive: true, force: true }))
it('inspects empty and repeated-resource packages without extraction', async () => {
  for (const manifest of [minimal, fixture]) {
    const prefix = packagePrefix(manifest)
    await writeFile(file, manifest.assets.length ? Buffer.concat([prefix, bytes]) : prefix)
    expect(await inspectServicePackage(file)).toEqual({ manifest, payloadOffset: prefix.length })
    expect(await readdir(dir)).toEqual(['sample.versai'])
  }
})
it.each([
  '../song.mp4',
  'C:\\Users\\image.png',
  'file:///etc/hosts',
  'https://example.com',
  'asset:' + '0'.repeat(64)
])('rejects unsafe or absent reference %s', (imagePath) => {
  const page = {
    ...cue.slides[0],
    elements: [{ type: 'image', x: 0, y: 0, w: 1, h: 1, imagePath }]
  }
  expect(
    serviceManifest.safeParse({ ...fixture, cues: [{ ...cue, slides: [page] }] }).success
  ).toBe(false)
})
it.each([
  { major: 2 },
  { required: ['new-player'] },
  { credentials: {} },
  { recovery: {} },
  { settings: {} },
  { assets: [...fixture.assets, ...fixture.assets] },
  { cues: [cue, cue] },
  { assets: [{ ...fixture.assets[0], link: '../media' }] },
  { assets: [{ ...fixture.assets[0], bytes: packageLimits.asset + 1 }] },
  { assets: [{ ...fixture.assets[0], rights: 'restricted' }] },
  { cues: [{ ...cue, rights: 'reference-only' }] },
  { cues: [] }
])('rejects invalid manifest %#', (patch) => {
  expect(serviceManifest.safeParse({ ...fixture, ...patch }).success).toBe(false)
})
it('accepts a reference-only dependency and compatible minor revision', () => {
  expect(
    serviceManifest.parse({
      ...minimal,
      minor: 1,
      cues: [
        {
          ...cue,
          rights: 'reference-only',
          slides: [],
          dependencies: [{ kind: 'translation', label: 'Local Bible', reason: 'restricted' }]
        }
      ]
    }).minor
  ).toBe(1)
})
it('rejects tampering, truncated and trailing data and oversized lengths', async () => {
  const valid = Buffer.concat([packagePrefix(fixture), bytes])
  for (const index of [0, 45, valid.length - 1]) {
    const copy = Buffer.from(valid)
    copy[index] ^= 1
    await writeFile(file, copy)
    await expect(inspectServicePackage(file)).rejects.toThrow()
  }
  for (const data of [
    valid.subarray(0, 5),
    valid.subarray(0, -1),
    Buffer.concat([valid, Buffer.from('x')])
  ]) {
    await writeFile(file, data)
    await expect(inspectServicePackage(file)).rejects.toThrow()
  }
  valid.writeUInt32BE(packageLimits.manifest + 1, 8)
  await writeFile(file, valid)
  await expect(inspectServicePackage(file)).rejects.toThrow(/size/)
})
it('rejects symlinks and cancellation before reading', async () => {
  await writeFile(file, packagePrefix(minimal))
  await symlink(file, file + '.link')
  await expect(inspectServicePackage(file + '.link')).rejects.toThrow(/regular/)
  await expect(inspectServicePackage(file, AbortSignal.abort())).rejects.toThrow()
})
