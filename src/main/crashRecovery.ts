import fs from 'fs'
import { writeTextFile } from './writeTextFile'
import fsPromises from 'fs/promises'
import path from 'path'
import { app } from 'electron'

/** Index at `userData/crash-recovery.json` — dirty-exit marker for VRS-063. */
export interface CrashRecoveryIndex {
  cleanExit: boolean
  autosaveDir: string | null
  projectName?: string
  savedAt?: number
  projectId?: string
}

const DEFAULT_INDEX: CrashRecoveryIndex = {
  cleanExit: true,
  autosaveDir: null
}

/** While true, autosave writes must not re-dirty the marker (quit flush race). */
let appIsQuitting = false

export function setAppQuitting(quitting: boolean): void {
  appIsQuitting = quitting
}

export function isAppQuitting(): boolean {
  return appIsQuitting
}

export function getCrashRecoveryPath(): string {
  return path.join(app.getPath('userData'), 'crash-recovery.json')
}

export function readCrashRecoveryIndexSync(): CrashRecoveryIndex {
  try {
    const raw = fs.readFileSync(getCrashRecoveryPath(), 'utf-8')
    const parsed = JSON.parse(raw) as Partial<CrashRecoveryIndex>
    return {
      cleanExit: typeof parsed.cleanExit === 'boolean' ? parsed.cleanExit : true,
      autosaveDir: typeof parsed.autosaveDir === 'string' ? parsed.autosaveDir : null,
      projectName: typeof parsed.projectName === 'string' ? parsed.projectName : undefined,
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : undefined,
      projectId: typeof parsed.projectId === 'string' ? parsed.projectId : undefined
    }
  } catch {
    return { ...DEFAULT_INDEX }
  }
}

export async function readCrashRecoveryIndex(): Promise<CrashRecoveryIndex> {
  try {
    const raw = await fsPromises.readFile(getCrashRecoveryPath(), 'utf-8')
    const parsed = JSON.parse(raw) as Partial<CrashRecoveryIndex>
    return {
      cleanExit: typeof parsed.cleanExit === 'boolean' ? parsed.cleanExit : true,
      autosaveDir: typeof parsed.autosaveDir === 'string' ? parsed.autosaveDir : null,
      projectName: typeof parsed.projectName === 'string' ? parsed.projectName : undefined,
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : undefined,
      projectId: typeof parsed.projectId === 'string' ? parsed.projectId : undefined
    }
  } catch {
    return { ...DEFAULT_INDEX }
  }
}

export function writeCrashRecoveryIndexSync(index: CrashRecoveryIndex): void {
  const filePath = getCrashRecoveryPath()
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, JSON.stringify(index, null, 2), 'utf-8')
}

export async function writeCrashRecoveryIndex(index: CrashRecoveryIndex): Promise<void> {
  const filePath = getCrashRecoveryPath()
  await fsPromises.mkdir(path.dirname(filePath), { recursive: true })
  await writeTextFile(filePath, JSON.stringify(index, null, 2))
}

export async function markDirtyExit(meta: {
  autosaveDir: string
  projectName?: string
  savedAt?: number
  projectId?: string
}): Promise<void> {
  if (appIsQuitting) {
    markCleanExitSync()
    return
  }
  await writeCrashRecoveryIndex({
    cleanExit: false,
    autosaveDir: meta.autosaveDir,
    projectName: meta.projectName,
    savedAt: meta.savedAt,
    projectId: meta.projectId
  })
  if (appIsQuitting) markCleanExitSync()
}

export function markCleanExitSync(): void {
  const prev = readCrashRecoveryIndexSync()
  writeCrashRecoveryIndexSync({
    ...prev,
    cleanExit: true
  })
}

export async function markCleanExit(): Promise<void> {
  const prev = await readCrashRecoveryIndex()
  await writeCrashRecoveryIndex({
    ...prev,
    cleanExit: true
  })
}
