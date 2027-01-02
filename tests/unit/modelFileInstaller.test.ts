import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  cancelModelInstall,
  installModelFiles,
  listActiveInstalls
} from '../../src/main/modelFileInstaller'

describe('modelFileInstaller cancellation (refinement 05)', () => {
  it('aborts an in-flight download, leaves no active job, and cleans up staging', async () => {
    const base = await mkdtemp(join(tmpdir(), 'versai-install-cancel-'))
    const dest = join(base, 'pack')
    let aborted = false
    let markStarted!: () => void
    const started = new Promise<void>((resolve) => {
      markStarted = resolve
    })
    try {
      const promise = installModelFiles(
        dest,
        [
          {
            path: 'model.bin',
            bytes: 10,
            sha256: '0'.repeat(64),
            url: 'https://example.invalid/m'
          }
        ],
        async (_url, _path, onProgress, signal) => {
          onProgress?.(0.25)
          markStarted()
          await new Promise<void>((_resolve, reject) => {
            signal?.addEventListener('abort', () => {
              aborted = true
              reject(new Error('Aborted'))
            })
          })
        }
      )

      await started
      expect(listActiveInstalls()).toHaveLength(1)
      expect(cancelModelInstall(dest)).toBe(true)
      await expect(promise).rejects.toThrow()
      expect(aborted).toBe(true)
      expect(listActiveInstalls()).toHaveLength(0)
      expect(cancelModelInstall(dest)).toBe(false)
      const leftover = (await readdir(base)).filter((name) => name.startsWith('.install-'))
      expect(leftover).toEqual([])
    } finally {
      await rm(base, { recursive: true, force: true })
    }
  })

  it('cancels cleanly before download starts when aborted during staging setup', async () => {
    const base = await mkdtemp(join(tmpdir(), 'versai-install-precancel-'))
    const dest = join(base, 'pack')
    const download = jest.fn()
    try {
      const promise = installModelFiles(
        dest,
        [
          {
            path: 'model.bin',
            bytes: 10,
            sha256: '0'.repeat(64),
            url: 'https://example.invalid/m'
          }
        ],
        download
      )
      expect(cancelModelInstall(dest)).toBe(true)
      await expect(promise).rejects.toThrow(/canceled/i)
      expect(download).not.toHaveBeenCalled()
      expect(listActiveInstalls()).toHaveLength(0)
      const leftover = (await readdir(base)).filter((name) => name.startsWith('.install-'))
      expect(leftover).toEqual([])
    } finally {
      await rm(base, { recursive: true, force: true })
    }
  })
})
