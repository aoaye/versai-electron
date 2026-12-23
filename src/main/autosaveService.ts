import { normalizeDocumentRecoverySnapshot } from '../shared/documentSessionRecovery'
import { isValidSnapshot } from './planValidation'
import fs from 'fs/promises'
import { createHash } from 'node:crypto'
import { writeTextFile } from './writeTextFile'
import path from 'path'
import { app } from 'electron'
import type { AutosaveProbeResult, AutosaveSnapshot, AutosaveWriteResult } from '../shared/types'
import { autosaveSlotPath, autosaveTempPath, planAutosaveRotation } from './autosaveRotation'
import { markCleanExit, markDirtyExit, readCrashRecoveryIndex } from './crashRecovery'

export {
  AUTOSAVE_SLOT_FILES,
  AUTOSAVE_ROTATION_ORDER,
  autosaveSlotPath,
  autosaveTempPath,
  planAutosaveRotation
} from './autosaveRotation'

export type { AutosaveProbeResult } from '../shared/types'

function safeProjectKey(key: string): string {
  // Project metadata is supplied by the file. It must remain a single path segment.
  if (/^[a-zA-Z0-9_-]{1,128}$/.test(key)) return key
  return 'plan-' + createHash('sha256').update(key).digest('hex')
}

/**
 * Resolve autosave directory.
 * Prefer `{projectPath}/.versai-autosave` when the project has a folder;
 * otherwise fall back to `userData/autosave/{projectId|untitled}`.
 */
export function resolveAutosaveDir(project: AutosaveSnapshot['project']): string {
  if (project?.path) {
    if (project.path.toLowerCase().endsWith('.json')) {
      const baseDir = path.dirname(project.path)
      const slug = project.id || path.basename(project.path, '.json') || 'default'
      return path.join(baseDir, '.versai-autosave', safeProjectKey(slug))
    }
    return path.join(project.path, '.versai-autosave')
  }
  const key = project?.id || 'untitled'
  return path.join(app.getPath('userData'), 'autosave', safeProjectKey(key))
}

const slots = ['current', 'previous', 'backup1', 'backup2'] as const
let writes: Promise<void> = Promise.resolve()

/** Serialize the end of an operator session with any beforeunload autosave. */
export function finishOperatorSession(): void {
  writes = writes
    .then(() => markCleanExit())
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
  await fs.mkdir(dir, { recursive: true })

  const tempPath = autosaveTempPath(dir)
  const payload = JSON.stringify(sanitizeDrafts(snapshot))
  if (Buffer.byteLength(payload) > maxSlotBytes)
    throw new Error('Plan exceeds the 64 MiB autosave limit.')
  await writeTextFile(tempPath, payload)

  // Verify the serialized plan before rotating any good recovery slots.
  const raw = await fs.readFile(tempPath, 'utf-8')
  const parsed: unknown = JSON.parse(raw)
  if (!isValidSnapshot(parsed)) {
    await fs.unlink(tempPath).catch(() => undefined)
    throw new Error('Autosave verification failed: invalid snapshot')
  }

  const rotation = planAutosaveRotation(dir)
  for (const { from, to } of rotation) {
    await safeRename(from, to)
  }

  const currentPath = autosaveSlotPath(dir, 'current')
  await fs.rename(tempPath, currentPath)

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

  if (index.cleanExit || !autosaveDir) {
    return { needsRecovery: false, autosaveDir }
  }

  let snapshot: AutosaveSnapshot | null = null
  for (const slot of slots) {
    snapshot = await tryReadSnapshot(autosaveSlotPath(autosaveDir, slot))
    if (snapshot) {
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
  if (index.autosaveDir) {
    for (const slot of slots) {
      const slotPath = autosaveSlotPath(index.autosaveDir, slot)
      const snapshot = await tryReadSnapshot(slotPath)
      if (snapshot && snapshot.documentRecovery) {
        const rest = { ...snapshot }
        delete rest.documentRecovery
        await writeTextFile(slotPath, JSON.stringify(rest, null, 2)).catch(() => {})
      }
    }
  }
  await markCleanExit()
}
