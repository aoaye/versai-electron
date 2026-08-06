import fs from 'fs'
import os from 'os'
import path from 'path'

jest.mock('electron', () => ({
  app: {
    getPath: jest.fn()
  }
}))

import { app } from 'electron'
import {
  getCrashRecoveryPath,
  isAppQuitting,
  markCleanExitSync,
  markDirtyExit,
  readCrashRecoveryIndex,
  readCrashRecoveryIndexSync,
  setAppQuitting,
  writeCrashRecoveryIndexSync
} from '../../src/main/crashRecovery'

describe('crash recovery marker', () => {
  let tmpDir: string

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'versai-crash-'))
    ;(app.getPath as jest.Mock).mockReturnValue(tmpDir)
    setAppQuitting(false)
  })

  afterEach(() => {
    setAppQuitting(false)
    fs.rmSync(tmpDir, { recursive: true, force: true })
  })

  it('defaults to cleanExit when file is missing', () => {
    const index = readCrashRecoveryIndexSync()
    expect(index.cleanExit).toBe(true)
    expect(index.autosaveDir).toBeNull()
  })

  it('writes dirty-exit metadata to userData/crash-recovery.json', async () => {
    await markDirtyExit({
      autosaveDir: 'C:/plans/Sunday/.versai-autosave',
      projectName: 'Sunday',
      savedAt: 12345,
      projectId: 'p1'
    })

    const filePath = getCrashRecoveryPath()
    expect(filePath.replace(/\\/g, '/')).toBe(
      path.join(tmpDir, 'crash-recovery.json').replace(/\\/g, '/')
    )
    const index = await readCrashRecoveryIndex()
    expect(index).toEqual({
      cleanExit: false,
      autosaveDir: 'C:/plans/Sunday/.versai-autosave',
      projectName: 'Sunday',
      savedAt: 12345,
      projectId: 'p1'
    })
  })

  it('markCleanExitSync sets cleanExit true while keeping autosaveDir', () => {
    writeCrashRecoveryIndexSync({
      cleanExit: false,
      autosaveDir: '/autosave',
      projectName: 'A'
    })
    markCleanExitSync()
    const index = readCrashRecoveryIndexSync()
    expect(index.cleanExit).toBe(true)
    expect(index.autosaveDir).toBe('/autosave')
  })

  it('does not re-dirty while app is quitting', async () => {
    setAppQuitting(true)
    expect(isAppQuitting()).toBe(true)
    writeCrashRecoveryIndexSync({
      cleanExit: false,
      autosaveDir: '/autosave'
    })
    await markDirtyExit({
      autosaveDir: '/other',
      projectName: 'ShouldNotStick'
    })
    const index = readCrashRecoveryIndexSync()
    expect(index.cleanExit).toBe(true)
    expect(index.autosaveDir).toBe('/autosave')
  })
})
