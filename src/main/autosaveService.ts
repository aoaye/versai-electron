import { normalizeDocumentRecoverySnapshot } from '../shared/documentSessionRecovery'
import { isValidSnapshot } from './planValidation'
import fs from 'fs/promises'
import { createHash, randomUUID } from 'node:crypto'
import { writeTextFile } from './writeTextFile'
import path from 'path'
import { app } from 'electron'
import type { AutosaveProbeResult, AutosaveSnapshot, AutosaveWriteResult } from '../shared/types'
import { autosaveSlotPath, planAutosaveRotation } from './autosaveRotation'
import {
  markCleanExitSync,
  markCleanExit,
  markDirtyExit,
  readCrashRecoveryIndex
} from './crashRecovery'

export {
  AUTOSAVE_SLOT_FILES,
  AUTOSAVE_ROTATION_ORDER,
  autosaveSlotPath,
  autosaveTempPath,
  planAutosaveRotation
} from './autosaveRotation'

export type { AutosaveProbeResult } from '../shared/types'

// Drafts may include other library material. Never place them in a shared plan folder.
export function resolveAutosaveDir(project: AutosaveSnapshot['project']): string {
  const key = project
    ? 'plan-' +
      createHash('sha256')
        .update(JSON.stringify([project.id, project.path || '']))
        .digest('hex')
    : 'untitled'
  return path.join(app.getPath('userData'), 'autosave', key)
}

async function ensurePrivateDirectory(dir: string): Promise<void> {
  for (const folder of [path.dirname(dir), dir]) {
    try {
      await fs.mkdir(folder, { mode: 0o700 })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
    if (!(await fs.lstat(folder)).isDirectory()) throw new Error('Invalid recovery directory')
  }
}

async function readableDirectory(dir: string): Promise<boolean> {
  try {
    return (await fs.lstat(path.dirname(dir))).isDirectory() && (await fs.lstat(dir)).isDirectory()
  } catch {
    return false
  }
}

const slots = ['current', 'previous', 'backup1', 'backup2'] as const
let writes: Promise<void> = Promise.resolve()

// A new process must not clear the previous session's marker simply by quitting
// before startup has succeeded. A completed write transfers ownership.
let ownsRecovery = false
export function finishOperatorSessionSync(): void {
  if (ownsRecovery) markCleanExitSync()
  ownsRecovery = false
}

/** Serialize the end of an operator session with any beforeunload autosave. */
export function finishOperatorSession(): void {
  writes = writes
    .then(async () => {
      if (ownsRecovery) await markCleanExit()
      ownsRecovery = false
    })
    .catch((error) => console.warn('Could not finish autosave session', error))
}

async function safeRename(from: string, to: string): Promise<void> {
  try {
    await fs.rename(from, to)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
}

// Guard the entire plan before parsing, separately from the 512 KiB draft budget.
const maxSlotBytes = 64 * 1024 * 1024

function sanitizeDrafts(snapshot: AutosaveSnapshot): AutosaveSnapshot {
  if (snapshot.documentRecovery === undefined) return snapshot
  const { documentRecovery, ...plan } = snapshot
  const bounded = normalizeDocumentRecoverySnapshot(documentRecovery)
  return bounded ? { ...plan, documentRecovery: bounded } : plan
}

async function tryReadSnapshot(filePath: string): Promise<AutosaveSnapshot | null> {
  try {
    const info = await fs.lstat(filePath)
    if (!info.isFile() || info.size > maxSlotBytes) return null
    const raw = await fs.readFile(filePath, 'utf-8')
    const parsed: unknown = JSON.parse(raw)
    if (!isValidSnapshot(parsed)) return null
    return sanitizeDrafts(parsed)
  } catch {
    return null
  }
}

function buildSummary(snapshot: AutosaveSnapshot): AutosaveProbeResult['summary'] {
  return {
    projectName: snapshot.project?.name,
    savedAt: snapshot.savedAt,
    itemCount: snapshot.items.length,
    projectId: snapshot.project?.id
  }
}

/**
 * Atomic autosave write: temp → verify JSON → rotate history → rename to current.
 * Marks crash-recovery index dirty after a successful write.
 */
export function writeAutosaveSnapshot(snapshot: AutosaveSnapshot): Promise<AutosaveWriteResult> {
  const pending = writes.then(() => persistSnapshot(snapshot))
  writes = pending.then(
    () => undefined,
    () => undefined
  )
  return pending
}
async function persistSnapshot(snapshot: AutosaveSnapshot): Promise<AutosaveWriteResult> {
  if (!isValidSnapshot(snapshot)) throw new Error('Invalid autosave snapshot')
  const dir = resolveAutosaveDir(snapshot.project)
  await ensurePrivateDirectory(dir)

  const tempPath = path.join(dir, randomUUID() + '.tmp')
  const payload = JSON.stringify(sanitizeDrafts(snapshot))
  if (Buffer.byteLength(payload) > maxSlotBytes)
    throw new Error('Plan exceeds the 64 MiB autosave limit.')
  const currentPath = autosaveSlotPath(dir, 'current')
  const staging = await fs.open(tempPath, 'wx', 0o600)
  try {
    try {
      await staging.writeFile(payload)
      await staging.sync()
    } finally {
      await staging.close()
    }

    // Verify the serialized plan before rotating any good recovery slots.
    const raw = await fs.readFile(tempPath, 'utf-8')
    const parsed: unknown = JSON.parse(raw)
    if (!isValidSnapshot(parsed)) {
      await fs.unlink(tempPath).catch(() => undefined)
      throw new Error('Autosave verification failed: invalid snapshot')
    }

    const rotation = planAutosaveRotation(dir)
    for (const { from, to } of rotation) {
      if (from !== currentPath) {
        await safeRename(from, to)
        continue
      }
      // Never move the only recoverable draft before the atomic replacement.
      // Rotation vacated previous. Copy exclusively so a linked target cannot be followed.
      try {
        const previous = await fs.lstat(from)
        if (previous.isFile() && previous.size <= maxSlotBytes)
          await fs.copyFile(from, to, fs.constants.COPYFILE_EXCL | fs.constants.COPYFILE_FICLONE)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
    }

    await fs.rename(tempPath, currentPath)
  } finally {
    await fs.unlink(tempPath).catch(() => {})
  }

  ownsRecovery = true
  await markDirtyExit({
    autosaveDir: dir,
    projectName: snapshot.project?.name,
    savedAt: snapshot.savedAt,
    projectId: snapshot.project?.id
  })

  return {
    dir,
    currentPath,
    savedAt: snapshot.savedAt
  }
}

/**
 * Probe dirty-exit + readable autosave. Try each slot in order, newest first.
 */
export async function probeAutosaveRecovery(): Promise<AutosaveProbeResult> {
  await writes
  const index = await readCrashRecoveryIndex()
  const autosaveDir = index.autosaveDir

  if (index.cleanExit || !autosaveDir || !(await readableDirectory(autosaveDir))) {
    return { needsRecovery: false, autosaveDir }
  }

  let snapshot: AutosaveSnapshot | null = null
  for (const slot of slots) {
    snapshot = await tryReadSnapshot(autosaveSlotPath(autosaveDir, slot))
    if (snapshot) {
      // A legacy or relocated slot cannot establish the destination of a future Save.
      if (snapshot.project?.path && resolveAutosaveDir(snapshot.project) !== autosaveDir) {
        snapshot.project = null
      }
      // Older plans can still be useful, but may predate an explicit draft discard.
      if (slot !== 'current') delete snapshot.documentRecovery
      break
    }
  }

  if (!snapshot) {
    return { needsRecovery: false, autosaveDir }
  }

  return {
    needsRecovery: true,
    snapshot,
    summary: buildSummary(snapshot),
    autosaveDir
  }
}

/** Mark clean exit and clear discarded documentRecovery drafts from active slots. */
export async function discardAutosaveRecovery(): Promise<void> {
  const index = await readCrashRecoveryIndex()
  if (
    index.autosaveDir &&
    path.dirname(index.autosaveDir) === path.join(app.getPath('userData'), 'autosave') &&
    (await readableDirectory(index.autosaveDir))
  ) {
    for (const slot of slots) {
      const slotPath = autosaveSlotPath(index.autosaveDir, slot)
      const snapshot = await tryReadSnapshot(slotPath)
      if (snapshot && snapshot.documentRecovery) {
        const rest = { ...snapshot }
        delete rest.documentRecovery
        await writeTextFile(slotPath, JSON.stringify(rest)).catch(() => {})
      }
    }
  }
  await markCleanExit()
}
