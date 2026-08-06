import path from 'path'
import type { AutosaveSlotName } from '../shared/types'

/** Filename per autosave history slot (newest → oldest). */
export const AUTOSAVE_SLOT_FILES: Record<AutosaveSlotName, string> = {
  current: 'current.json',
  previous: 'previous.json',
  backup1: 'backup1.json',
  backup2: 'backup2.json'
}

/** Rotation order: Backup2 ← Backup1 ← Previous ← Current ← new write. */
export const AUTOSAVE_ROTATION_ORDER: AutosaveSlotName[] = [
  'backup2',
  'backup1',
  'previous',
  'current'
]

export function autosaveSlotPath(dir: string, slot: AutosaveSlotName): string {
  return path.join(dir, AUTOSAVE_SLOT_FILES[slot])
}

export function autosaveTempPath(dir: string): string {
  return path.join(dir, 'current.json.tmp')
}

/**
 * Pure rotation plan: rename sources into older slots before promoting temp → current.
 * Returned so callers apply renames without clobbering (oldest target first).
 */
export function planAutosaveRotation(dir: string): Array<{ from: string; to: string }> {
  const moves: Array<{ from: string; to: string }> = []
  // backup1 → backup2, previous → backup1, current → previous
  const chain: AutosaveSlotName[] = ['backup1', 'previous', 'current']
  const targets: AutosaveSlotName[] = ['backup2', 'backup1', 'previous']
  for (let i = 0; i < chain.length; i++) {
    moves.push({
      from: autosaveSlotPath(dir, chain[i]),
      to: autosaveSlotPath(dir, targets[i])
    })
  }
  return moves
}
