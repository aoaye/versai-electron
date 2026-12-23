import fs from 'fs'
import os from 'os'
import path from 'path'
import type { AutosaveSnapshot } from '../../src/shared/types'

jest.mock('electron', () => ({
  app: {
    getPath: jest.fn()
  }
}))

import { app } from 'electron'
import { writeCrashRecoveryIndexSync, setAppQuitting } from '../../src/main/crashRecovery'
import {
  finishOperatorSession,
  finishOperatorSessionSync,
  resolveAutosaveDir,
  probeAutosaveRecovery,
  writeAutosaveSnapshot
} from '../../src/main/autosaveService'
import { autosaveSlotPath } from '../../src/main/autosaveRotation'

function sampleSnapshot(overrides?: Partial<AutosaveSnapshot>): AutosaveSnapshot {
  return {
    version: 1,
    savedAt: 1_700_000_000_000,
    project: {
      id: 'p1',
      name: 'Sunday',
      path: '',
      lastModified: 1
    },
    items: [{ id: 'song1', title: 'Song', type: 'song' }],
    slidesByItemId: {
      song1: [{ id: 's1', text: 'Hello' }]
    },
    session: {
      activeId: 'song1',
      liveId: 'song1',
      activeSlideId: 's1',
      liveSlideId: 's1',
      selectedTab: 'buttons'
    },
    ...overrides
  }
}

describe('probeAutosaveRecovery', () => {
  let userData: string
  let autosaveDir: string

  beforeEach(() => {
    userData = fs.mkdtempSync(path.join(os.tmpdir(), 'versai-probe-ud-'))
    autosaveDir = fs.mkdtempSync(path.join(os.tmpdir(), 'versai-probe-as-'))
    ;(app.getPath as jest.Mock).mockReturnValue(userData)
    setAppQuitting(false)
  })

  afterEach(() => {
    setAppQuitting(false)
    fs.rmSync(userData, { recursive: true, force: true })
    fs.rmSync(autosaveDir, { recursive: true, force: true })
  })

  it('preserves a previous process marker on shutdown before a successful probe or write', async () => {
    fs.writeFileSync(autosaveSlotPath(autosaveDir, 'current'), JSON.stringify(sampleSnapshot()))
    writeCrashRecoveryIndexSync({ cleanExit: false, autosaveDir })
    finishOperatorSession()
    await probeAutosaveRecovery()
    finishOperatorSessionSync()
    expect((await probeAutosaveRecovery()).needsRecovery).toBe(true)
  })
  it('keeps the previous draft current when the atomic replacement fails', async () => {
    const previous = sampleSnapshot({
      documentRecovery: {
        schemaVersion: 1,
        savedAt: 1,
        sessions: [
          {
            sessionId: 'old',
            kind: 'song',
            title: 'Keep',
            isDirty: true,
            draft: { kind: 'song', title: 'Keep', payload: '{}' }
          }
        ]
      }
    })
    const { currentPath } = await writeAutosaveSnapshot(previous)
    const rename = fs.promises.rename
    const fault = jest.spyOn(fs.promises, 'rename').mockImplementation(async (from, to) => {
      if (to === currentPath) throw new Error('injected failure')
      await rename(from, to)
    })
    try {
      await expect(writeAutosaveSnapshot(sampleSnapshot())).rejects.toThrow('injected failure')
      expect((await probeAutosaveRecovery()).snapshot?.documentRecovery).toEqual(
        previous.documentRecovery
      )
    } finally {
      fault.mockRestore()
    }
  })
  it('keeps discarded work out of recovery after window close and tracks the next session', async () => {
    const pending = writeAutosaveSnapshot(sampleSnapshot())
    finishOperatorSession()
    expect((await probeAutosaveRecovery()).needsRecovery).toBe(false)
    await pending
    await writeAutosaveSnapshot(sampleSnapshot())
    expect((await probeAutosaveRecovery()).needsRecovery).toBe(true)
  })

  it('returns needsRecovery false when cleanExit', async () => {
    writeCrashRecoveryIndexSync({
      cleanExit: true,
      autosaveDir
    })
    const result = await probeAutosaveRecovery()
    expect(result.needsRecovery).toBe(false)
  })

  it('reads current.json when dirty', async () => {
    const snapshot = sampleSnapshot()
    fs.writeFileSync(autosaveSlotPath(autosaveDir, 'current'), JSON.stringify(snapshot), 'utf-8')
    writeCrashRecoveryIndexSync({
      cleanExit: false,
      autosaveDir,
      projectName: 'Sunday'
    })

    const result = await probeAutosaveRecovery()
    expect(result.needsRecovery).toBe(true)
    expect(result.snapshot?.project?.name).toBe('Sunday')
    expect(result.summary?.itemCount).toBe(1)
    expect(result.autosaveDir).toBe(autosaveDir)
  })

  it.each([
    ['duplicate occurrence', { items: [...sampleSnapshot().items, ...sampleSnapshot().items] }],
    ['empty ID', { items: [{ id: '', title: 'Blank', type: 'song' }] }],
    ['invalid item type', { items: [{ id: 'a', title: 'Blank', type: 'bad' }] }],
    ['missing slides map', { slidesByItemId: undefined }],
    ['array as slides map', { slidesByItemId: [] }],
    ['malformed slide', { slidesByItemId: { song1: [{ id: 's1', text: null }] } }],
    ['invalid session', { session: [] }]
  ])('skips valid JSON with %s and protects the last good save', async (_, patch) => {
    const good = sampleSnapshot({ savedAt: 1 })
    const { dir, currentPath } = await writeAutosaveSnapshot(good)
    const broken = { ...good, savedAt: 2, ...patch }
    await expect(writeAutosaveSnapshot(broken as AutosaveSnapshot)).rejects.toThrow(
      'Invalid autosave'
    )
    expect(JSON.parse(fs.readFileSync(currentPath, 'utf8'))).toEqual(good)
    await writeAutosaveSnapshot(sampleSnapshot({ savedAt: 3 }))
    fs.writeFileSync(currentPath, JSON.stringify(broken))
    expect((await probeAutosaveRecovery()).snapshot).toEqual(good)
    expect(fs.existsSync(autosaveSlotPath(dir, 'backup1'))).toBe(false)
  })

  it('preserves independent occurrences, pinned versions and rich slide fields without a saved plan', async () => {
    const items = ['first', 'repeat'].map((id) => ({
      ...sampleSnapshot().items[0],
      id,
      librarySongId: 'song1',
      songVersionId: 'v1',
      songVersionPolicy: 'pinned' as const
    }))
    const snapshot = sampleSnapshot({
      project: null,
      items,
      slidesByItemId: {
        first: [{ id: 'one', text: 'Verse', roleContent: { title: 'Opening' } }],
        repeat: [{ id: 'two', text: 'Chorus', notes: 'Repeat twice' }]
      }
    })
    await writeAutosaveSnapshot(snapshot)
    expect((await probeAutosaveRecovery()).snapshot).toEqual(snapshot)
  })

  it('falls back to previous.json when current is corrupt', async () => {
    const previous = sampleSnapshot({
      savedAt: 99,
      project: { id: 'p1', name: 'FromPrevious', path: '', lastModified: 1 }
    })
    fs.writeFileSync(autosaveSlotPath(autosaveDir, 'current'), '{not-json', 'utf-8')
    fs.writeFileSync(autosaveSlotPath(autosaveDir, 'previous'), JSON.stringify(previous), 'utf-8')
    writeCrashRecoveryIndexSync({
      cleanExit: false,
      autosaveDir
    })

    const result = await probeAutosaveRecovery()
    expect(result.needsRecovery).toBe(true)
    expect(result.snapshot?.project?.name).toBe('FromPrevious')
    expect(result.snapshot?.savedAt).toBe(99)
  })

  it('returns needsRecovery false when both slots are unreadable', async () => {
    fs.writeFileSync(autosaveSlotPath(autosaveDir, 'current'), '@@@', 'utf-8')
    writeCrashRecoveryIndexSync({
      cleanExit: false,
      autosaveDir
    })

    const result = await probeAutosaveRecovery()
    expect(result.needsRecovery).toBe(false)
    expect(result.snapshot).toBeUndefined()
  })

  it('marks dirty after successful writeAutosaveSnapshot', async () => {
    const snapshot = sampleSnapshot({
      project: {
        id: 'p1',
        name: 'Sunday',
        path: path.join(autosaveDir, 'project-root'),
        lastModified: 1
      }
    })
    fs.mkdirSync(snapshot.project!.path, { recursive: true })

    await writeAutosaveSnapshot(snapshot)

    const probe = await probeAutosaveRecovery()
    expect(probe.needsRecovery).toBe(true)
    expect(probe.snapshot?.project?.name).toBe('Sunday')
  })

  it('keeps recovery snapshots inside their directory even with a path-like project ID', () => {
    const snapshot = sampleSnapshot()
    const actual = resolveAutosaveDir({
      ...snapshot.project!,
      path: path.join(userData, 'plan.json'),
      id: '../../elsewhere'
    })
    expect(path.dirname(actual)).toBe(path.join(userData, 'autosave'))
  })
  it('serializes competing writes and recovers older backups after two damaged slots', async () => {
    const results = await Promise.all(
      [1, 2, 3, 4].map((savedAt) => writeAutosaveSnapshot(sampleSnapshot({ savedAt })))
    )
    expect((await probeAutosaveRecovery()).snapshot?.savedAt).toBe(4)
    for (const slot of ['current', 'previous'] as const)
      fs.writeFileSync(autosaveSlotPath(results[3].dir, slot), '{')
    expect((await probeAutosaveRecovery()).snapshot?.savedAt).toBe(2)
  })

  it('never restores discarded drafts from an older plan slot', async () => {
    const snapshot = sampleSnapshot({
      documentRecovery: {
        schemaVersion: 1,
        savedAt: 1,
        sessions: [
          {
            sessionId: 'old',
            kind: 'song',
            title: 'Old',
            isDirty: true,
            draft: { kind: 'song', title: 'Old', payload: '{}' }
          }
        ]
      }
    })
    await writeAutosaveSnapshot(snapshot)
    const { dir } = await writeAutosaveSnapshot(sampleSnapshot())
    fs.writeFileSync(autosaveSlotPath(dir, 'current'), '{')
    const probe = await probeAutosaveRecovery()
    expect(probe.needsRecovery).toBe(true)
    expect(probe.snapshot?.documentRecovery).toBeUndefined()
  })

  it('filters oversized draft envelopes before disk and IPC, rejecting oversized slots before parsing', async () => {
    const snapshot = sampleSnapshot({
      documentRecovery: {
        schemaVersion: 1,
        savedAt: 1,
        sessions: [{ sessionId: 'old', kind: 'song', title: '歌'.repeat(180000), isDirty: true }]
      }
    })
    const { currentPath } = await writeAutosaveSnapshot(snapshot)
    expect(JSON.parse(fs.readFileSync(currentPath, 'utf8')).documentRecovery).toBeUndefined()
    fs.writeFileSync(currentPath, JSON.stringify(snapshot))
    const result = await probeAutosaveRecovery()
    expect(result.needsRecovery).toBe(true)
    expect(result.snapshot?.documentRecovery).toBeUndefined()
    fs.truncateSync(currentPath, 65 * 1024 * 1024)
    expect((await probeAutosaveRecovery()).needsRecovery).toBe(false)
  })

  it('isolates same-ID plans and detaches tampered recovery locations', async () => {
    const snapshot = sampleSnapshot()
    snapshot.project!.path = path.join(autosaveDir, 'first.json')
    const { dir, currentPath } = await writeAutosaveSnapshot(snapshot)
    expect((await probeAutosaveRecovery()).snapshot?.project?.path).toBe(snapshot.project!.path)
    snapshot.project!.path = path.join(autosaveDir, 'other.json')
    expect(resolveAutosaveDir(snapshot.project)).not.toBe(dir)
    fs.writeFileSync(currentPath, JSON.stringify(snapshot))
    expect((await probeAutosaveRecovery()).snapshot?.project).toBeNull()
    expect(fs.readdirSync(autosaveDir)).toEqual([])
  })
  it('refuses linked recovery folders and never stages through predictable links', async () => {
    const snapshot = sampleSnapshot()
    const dir = resolveAutosaveDir(snapshot.project)
    const target = path.join(autosaveDir, 'file')
    fs.writeFileSync(target, 'untouched')
    fs.mkdirSync(dir, { recursive: true })
    fs.symlinkSync(target, path.join(dir, 'current.json.tmp'))
    await writeAutosaveSnapshot(snapshot)
    expect(fs.readFileSync(target, 'utf8')).toBe('untouched')
    fs.renameSync(dir, dir + '-old')
    fs.symlinkSync(autosaveDir, dir, 'dir')
    await expect(writeAutosaveSnapshot(snapshot)).rejects.toThrow('Invalid recovery directory')
    expect((await probeAutosaveRecovery()).needsRecovery).toBe(false)
    expect(fs.readdirSync(autosaveDir)).toEqual(['file'])
  })
})
