import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  asrPackDirectory,
  installAsrPack,
  listAsrPacks
} from '../../../src/main/transcription/packInstaller'
jest.mock('../../../src/main/transcription/packFiles.json', () =>
  ['nemotron-en', 'nemotron-multi', 'parakeet-tdt-en'].map((id) => ({
    id,
    repo: 'test/fixture',
    revision: 'abc',
    files: [
      {
        path: 'tokenizer/vocab.json',
        bytes: 3,
        sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
      }
    ]
  }))
)

it('publishes only verified revisions, retries interrupted installs and coalesces concurrent requests', async () => {
  const root = await mkdtemp(join(tmpdir(), 'versai-asr-install-'))
  try {
    await expect(
      installAsrPack(root, 'nemotron-multi', async (_url, file) => {
        await writeFile(file, 'bad')
      })
    ).rejects.toThrow('unexpected model file')
    expect((await listAsrPacks(root)).find((pack) => pack.id === 'nemotron-multi')?.installed).toBe(
      false
    )
    const download = jest.fn(async (_url: string, file: string) => {
      await writeFile(file, 'abc')
    })
    await Promise.all([
      installAsrPack(root, 'nemotron-multi', download),
      installAsrPack(root, 'nemotron-multi', download)
    ])
    await installAsrPack(root, 'nemotron-multi', download)
    expect(download).toHaveBeenCalledTimes(1)
    await writeFile(join(asrPackDirectory(root, 'nemotron-multi'), 'tokenizer', 'vocab.json'), '')
    await installAsrPack(root, 'nemotron-multi', download)
    expect(download).toHaveBeenCalledTimes(2)
    expect(download.mock.calls[0][0]).toBe(
      'https://huggingface.co/test/fixture/resolve/abc/tokenizer/vocab.json'
    )
    expect((await listAsrPacks(root)).find((pack) => pack.id === 'nemotron-multi')).toMatchObject({
      installed: true,
      progress: null
    })
  } finally {
    await rm(root, { force: true, recursive: true })
  }
})
