import {
  AUTOSAVE_SLOT_FILES,
  AUTOSAVE_ROTATION_ORDER,
  autosaveSlotPath,
  autosaveTempPath,
  planAutosaveRotation
} from '../../src/main/autosaveRotation'

describe('autosave rotation helpers', () => {
  it('maps slots to stable filenames', () => {
    expect(AUTOSAVE_SLOT_FILES.current).toBe('current.json')
    expect(AUTOSAVE_SLOT_FILES.previous).toBe('previous.json')
    expect(AUTOSAVE_SLOT_FILES.backup1).toBe('backup1.json')
    expect(AUTOSAVE_SLOT_FILES.backup2).toBe('backup2.json')
  })

  it('orders history newest to oldest for documentation', () => {
    expect(AUTOSAVE_ROTATION_ORDER).toEqual(['backup2', 'backup1', 'previous', 'current'])
  })

  it('builds slot and temp paths under the autosave dir', () => {
    const dir = '/data/.versai-autosave'
    expect(autosaveSlotPath(dir, 'current').replace(/\\/g, '/')).toBe(
      '/data/.versai-autosave/current.json'
    )
    expect(autosaveTempPath(dir).replace(/\\/g, '/')).toBe(
      '/data/.versai-autosave/current.json.tmp'
    )
  })

  it('plans rotation without clobbering: backup1→2, previous→1, current→previous', () => {
    const dir = 'C:/plans/Sunday/.versai-autosave'
    const plan = planAutosaveRotation(dir)
    expect(plan).toHaveLength(3)
    expect(plan[0].from.replace(/\\/g, '/')).toContain('backup1.json')
    expect(plan[0].to.replace(/\\/g, '/')).toContain('backup2.json')
    expect(plan[1].from.replace(/\\/g, '/')).toContain('previous.json')
    expect(plan[1].to.replace(/\\/g, '/')).toContain('backup1.json')
    expect(plan[2].from.replace(/\\/g, '/')).toContain('current.json')
    expect(plan[2].to.replace(/\\/g, '/')).toContain('previous.json')
  })
})

jest.mock('electron', () => ({
  app: {
    getPath: jest.fn().mockReturnValue('C:/UserData')
  }
}))

import { resolveAutosaveDir } from '../../src/main/autosaveService'
import { app } from 'electron'

describe('resolveAutosaveDir', () => {
  beforeEach(() => {
    ;(app.getPath as jest.Mock).mockReturnValue('C:/UserData')
  })

  it('keeps recovery private for plans on shared drives', () => {
    const dir = resolveAutosaveDir({
      id: 'p1',
      name: 'Sunday',
      path: 'C:/plans/Sunday',
      lastModified: 1
    })
    expect(dir.replace(/\\/g, '/')).toMatch(/^C:\/UserData\/autosave\/plan-[a-f0-9]{64}$/)
  })

  it('keeps named plans separate from untitled sessions', () => {
    const dir = resolveAutosaveDir({
      id: 'p1',
      name: 'Untitled',
      path: '',
      lastModified: 1
    })
    expect(dir.replace(/\\/g, '/')).toMatch(/^C:\/UserData\/autosave\/plan-[a-f0-9]{64}$/)
  })

  it('uses untitled key when project is null', () => {
    const dir = resolveAutosaveDir(null)
    expect(dir.replace(/\\/g, '/')).toBe('C:/UserData/autosave/untitled')
  })
})
