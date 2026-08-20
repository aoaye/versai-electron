import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pruneRecordings, wipeRecordings } from '../../../src/main/recording/retention'

describe('recording retention', () => {
  let dir: string

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'versai-rec-'))
  })

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true })
  })

  function writePair(name: string, mtimeMs: number, wavBytes = 100): void {
    const wavPath = path.join(dir, `${name}.wav`)
    const metaPath = path.join(dir, `${name}.json`)
    fs.writeFileSync(wavPath, Buffer.alloc(wavBytes))
    fs.writeFileSync(metaPath, JSON.stringify({ recordingId: name }))
    const atime = new Date(mtimeMs)
    const mtime = new Date(mtimeMs)
    fs.utimesSync(wavPath, atime, mtime)
    fs.utimesSync(metaPath, atime, mtime)
  }

  it('deletes recordings older than retentionDays', () => {
    const now = Date.parse('2026-08-20T12:00:00.000Z')
    writePair('old', now - 40 * 24 * 60 * 60 * 1000)
    writePair('fresh', now - 2 * 24 * 60 * 60 * 1000)

    const result = pruneRecordings({
      recordingsDir: dir,
      retentionDays: 30,
      maxBytes: 0,
      nowMs: now
    })

    expect(result.deletedFiles.some((f) => f.endsWith('old.wav'))).toBe(true)
    expect(fs.existsSync(path.join(dir, 'old.wav'))).toBe(false)
    expect(fs.existsSync(path.join(dir, 'fresh.wav'))).toBe(true)
    expect(result.remainingCount).toBe(1)
  })

  it('deletes oldest files when over maxBytes', () => {
    const now = Date.now()
    writePair('a', now - 3000, 500)
    writePair('b', now - 2000, 500)
    writePair('c', now - 1000, 500)

    const result = pruneRecordings({
      recordingsDir: dir,
      retentionDays: 0,
      maxBytes: 900,
      nowMs: now
    })

    expect(result.remainingCount).toBeLessThanOrEqual(1)
    expect(fs.existsSync(path.join(dir, 'c.wav'))).toBe(true)
    expect(fs.existsSync(path.join(dir, 'a.wav'))).toBe(false)
  })

  it('wipeRecordings removes all wav and sidecar files', () => {
    writePair('x', Date.now())
    writePair('y', Date.now())
    const result = wipeRecordings(dir)
    expect(result.deletedFiles.length).toBeGreaterThanOrEqual(4)
    expect(fs.readdirSync(dir)).toEqual([])
  })

  it('never deletes excludePaths even when over age/size caps', () => {
    const now = Date.parse('2026-08-20T12:00:00.000Z')
    writePair('old', now - 40 * 24 * 60 * 60 * 1000, 500)
    writePair('active', now - 1 * 24 * 60 * 60 * 1000, 500)
    const activeWav = path.join(dir, 'active.wav')
    const activeMeta = path.join(dir, 'active.json')

    const result = pruneRecordings({
      recordingsDir: dir,
      retentionDays: 7,
      maxBytes: 100,
      nowMs: now,
      excludePaths: [activeWav, activeMeta]
    })

    expect(fs.existsSync(activeWav)).toBe(true)
    expect(fs.existsSync(activeMeta)).toBe(true)
    expect(result.deletedFiles.some((f) => f.includes('active'))).toBe(false)
    expect(fs.existsSync(path.join(dir, 'old.wav'))).toBe(false)
  })
})
