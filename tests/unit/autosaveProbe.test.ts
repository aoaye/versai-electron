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
    expect(path.dirname(actual)).toBe(path.join(userData, '.versai-autosave'))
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
})
