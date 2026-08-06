import fs from 'fs/promises'
import path from 'path'
import { app } from 'electron'
import type { AutosaveSnapshot, AutosaveWriteResult } from '../shared/types'
import { autosaveSlotPath, autosaveTempPath, planAutosaveRotation } from './autosaveRotation'

export {
  AUTOSAVE_SLOT_FILES,
  AUTOSAVE_ROTATION_ORDER,
  autosaveSlotPath,
  autosaveTempPath,
  planAutosaveRotation
} from './autosaveRotation'

/**
 * Resolve autosave directory.
 * Prefer `{projectPath}/.versai-autosave` when the project has a folder;
 * otherwise fall back to `userData/autosave/{projectId|untitled}`.
 */
export function resolveAutosaveDir(project: AutosaveSnapshot['project']): string {
  if (project?.path) {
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

/**
 * Atomic autosave write: temp → verify JSON → rotate history → rename to current.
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

  return {
    dir,
    currentPath,
    savedAt: snapshot.savedAt
  }
}
