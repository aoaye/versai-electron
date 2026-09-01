import {
  applyStageProfileCommand,
  invertStageProfileCommand,
  type StageProfileCommand
} from './commands'
import type { StageProfile } from './types'

export const STAGE_PROFILE_HISTORY_MAX_ENTRIES = 100

export interface StageProfileHistoryEntry {
  commands: StageProfileCommand[]
  inverseCommands: StageProfileCommand[]
  beforeRevision: number
  afterRevision: number
}

export interface StageProfileHistoryState {
  profile: StageProfile
  past: StageProfileHistoryEntry[]
  future: StageProfileHistoryEntry[]
}

export function createStageProfileHistory(profile: StageProfile): StageProfileHistoryState {
  return { profile, past: [], future: [] }
}

export function pushStageProfileCommand(
  state: StageProfileHistoryState,
  command: StageProfileCommand
): StageProfileHistoryState {
  const before = state.profile
  const inverse = invertStageProfileCommand(before, command)
  const next = applyStageProfileCommand(before, command)
  if (next === before || next.revision === before.revision) {
    // Still accept replace even if revision matches
    if (command.type !== 'replace' && JSON.stringify(next) === JSON.stringify(before)) {
      return state
    }
  }
  const entry: StageProfileHistoryEntry = {
    commands: [command],
    inverseCommands: [inverse],
    beforeRevision: before.revision,
    afterRevision: next.revision
  }
  const past = [...state.past, entry].slice(-STAGE_PROFILE_HISTORY_MAX_ENTRIES)
  return { profile: next, past, future: [] }
}

export function undoStageProfileHistory(state: StageProfileHistoryState): StageProfileHistoryState {
  const entry = state.past[state.past.length - 1]
  if (!entry) return state
  let profile = state.profile
  for (const cmd of entry.inverseCommands) {
    profile = applyStageProfileCommand(profile, cmd)
  }
  return {
    profile,
    past: state.past.slice(0, -1),
    future: [entry, ...state.future]
  }
}

export function redoStageProfileHistory(state: StageProfileHistoryState): StageProfileHistoryState {
  const entry = state.future[0]
  if (!entry) return state
  let profile = state.profile
  for (const cmd of entry.commands) {
    profile = applyStageProfileCommand(profile, cmd)
  }
  return {
    profile,
    past: [...state.past, entry],
    future: state.future.slice(1)
  }
}
