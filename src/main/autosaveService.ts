import fs from 'fs/promises'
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
      return path.join(baseDir, '.versai-autosave', slug)
    }
    return path.join(project.path, '.versai-autosave')
  }
  const key = project?.id || 'untitled'
  return path.join(app.getPath('userData'), 'autosave', key)
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath)
    return true
  } catch {
    return false
  }
}

async function safeRename(from: string, to: string): Promise<void> {
  if (!(await pathExists(from))) return
  // Windows: destination must not exist for rename
  if (await pathExists(to)) {
    await fs.unlink(to)
  }
  await fs.rename(from, to)
}

function isValidSnapshot(value: unknown): value is AutosaveSnapshot {
  if (!value || typeof value !== 'object') return false
  const s = value as Partial<AutosaveSnapshot>
  return (
    s.version === 1 &&
    typeof s.savedAt === 'number' &&
    Array.isArray(s.items) &&
    s.slidesByItemId !== null &&
    typeof s.slidesByItemId === 'object' &&
    s.session !== null &&
    typeof s.session === 'object'
  )
}

async function tryReadSnapshot(filePath: string): Promise<AutosaveSnapshot | null> {
  try {
    const raw = await fs.readFile(filePath, 'utf-8')
    const parsed: unknown = JSON.parse(raw)
    if (!isValidSnapshot(parsed)) return null
    return parsed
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
export async function writeAutosaveSnapshot(
  snapshot: AutosaveSnapshot
): Promise<AutosaveWriteResult> {
  const dir = resolveAutosaveDir(snapshot.project)
  await fs.mkdir(dir, { recursive: true })

  const tempPath = autosaveTempPath(dir)
  const payload = JSON.stringify(snapshot, null, 2)
  await fs.writeFile(tempPath, payload, 'utf-8')

  // Verify written file parses as JSON with expected version
  const raw = await fs.readFile(tempPath, 'utf-8')
  const parsed = JSON.parse(raw) as AutosaveSnapshot
  if (parsed.version !== 1 || typeof parsed.savedAt !== 'number') {
    await fs.unlink(tempPath).catch(() => undefined)
    throw new Error('Autosave verification failed: invalid snapshot')
  }

  const rotation = planAutosaveRotation(dir)
  for (const { from, to } of rotation) {
    await safeRename(from, to)
  }

  const currentPath = autosaveSlotPath(dir, 'current')
  await safeRename(tempPath, currentPath)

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
 * Probe dirty-exit + readable autosave. Prefers current.json; falls back to previous.json.
 */
export async function probeAutosaveRecovery(): Promise<AutosaveProbeResult> {
  const index = await readCrashRecoveryIndex()
  const autosaveDir = index.autosaveDir

  if (index.cleanExit || !autosaveDir) {
    return { needsRecovery: false, autosaveDir }
  }

  const currentPath = autosaveSlotPath(autosaveDir, 'current')
  let snapshot = await tryReadSnapshot(currentPath)
  if (!snapshot) {
    const previousPath = autosaveSlotPath(autosaveDir, 'previous')
    snapshot = await tryReadSnapshot(previousPath)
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
    for (const slot of ['current', 'previous'] as const) {
      const slotPath = autosaveSlotPath(index.autosaveDir, slot)
      const snapshot = await tryReadSnapshot(slotPath)
      if (snapshot && snapshot.documentRecovery) {
        const rest = { ...snapshot }
        delete rest.documentRecovery
        await fs.writeFile(slotPath, JSON.stringify(rest, null, 2), 'utf-8').catch(() => {})
      }
    }
  }
  await markCleanExit()
}
