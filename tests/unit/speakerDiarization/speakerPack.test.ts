import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { installModelFiles, packComplete, packProgress } from '../../../src/main/modelFileInstaller'
import {
  getSpeakerPackStatus,
  resolveBundledSpeakerPackDir,
  resolveVerifiedSpeakerPack
} from '../../../src/main/speakerDiarization/speakerPack'

it('rejects same-size corruption, repairs only with verified data and shares concurrent downloads', async () => {
  const root = await mkdtemp(join(tmpdir(), 'versai-speaker-pack-'))
  try {
    expect(await getSpeakerPackStatus(root, null)).toEqual({
      installed: false,
      progress: null,
      bytes: 39109202
    })
    expect(await resolveVerifiedSpeakerPack(root, null)).toBeNull()
    const dir = join(root, 'fixture')
    const file = join(dir, 'model.onnx')
    const files = [
      {
        path: 'model.onnx',
        url: 'test',
        bytes: 3,
        sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
      }
    ]
    const download = jest.fn(async (_url: string, dest: string) => writeFile(dest, 'abc'))
    const install = (): Promise<void> => installModelFiles(dir, files, download, true)
    const first = install()
    expect(packProgress(dir)).toBe(0)
    await Promise.all([first, install()])
    expect(download).toHaveBeenCalledTimes(1)
    await writeFile(file, 'bad')
    expect(await packComplete(dir, files, true)).toBe(false)
    await expect(
      installModelFiles(dir, files, async (_url, dest) => writeFile(dest, 'err'), true)
    ).rejects.toThrow('unexpected model file')
    expect(await readFile(file, 'utf8')).toBe('bad')
    expect(packProgress(dir)).toBeNull()
    await install()
    expect(await packComplete(dir, files, true)).toBe(true)
    expect(download).toHaveBeenCalledTimes(2)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('resolves bundled speaker pack automatically and falls back safely when missing or corrupt', async () => {
  const bundledDir = resolveBundledSpeakerPackDir()
  expect(bundledDir).not.toBeNull()
  const emptyRoot = await mkdtemp(join(tmpdir(), 'versai-speaker-bundled-'))
  const corruptDir = await mkdtemp(join(tmpdir(), 'versai-speaker-corrupt-'))
  try {
    // Resolves bundled pack out of the box with empty userData.
    const resolved = await resolveVerifiedSpeakerPack(emptyRoot)
    expect(resolved).not.toBeNull()
    expect(resolved?.segmentationModel.startsWith(bundledDir!)).toBe(true)
    expect(resolved?.embeddingModel.startsWith(bundledDir!)).toBe(true)
    expect((await getSpeakerPackStatus(emptyRoot)).installed).toBe(true)

    // Corrupt bundled directory falls back gracefully to null / installed: false.
    await mkdir(corruptDir, { recursive: true })
    await writeFile(join(corruptDir, 'segmentation.onnx'), 'corrupt')
    await writeFile(join(corruptDir, 'embedding.onnx'), 'corrupt')
    expect(await resolveVerifiedSpeakerPack(emptyRoot, corruptDir)).toBeNull()
    expect((await getSpeakerPackStatus(emptyRoot, corruptDir)).installed).toBe(false)
  } finally {
    await rm(emptyRoot, { recursive: true, force: true })
    await rm(corruptDir, { recursive: true, force: true })
  }
})
