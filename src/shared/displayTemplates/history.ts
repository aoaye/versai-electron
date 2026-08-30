import {
  applyDisplayTemplateCommand,
  invertDisplayTemplateCommand,
  type DisplayTemplateCommand
} from './commands'
import type { DisplayTemplate } from './types'

export const DISPLAY_TEMPLATE_HISTORY_MAX_ENTRIES = 100
export const DISPLAY_TEMPLATE_HISTORY_MAX_BYTES = 2 * 1024 * 1024
export const DISPLAY_TEMPLATE_TYPING_COALESCE_MS = 800

export interface DisplayTemplateHistoryLimits {
  maxEntries: number
  maxBytes: number
}

export interface DisplayTemplateHistoryEntry {
  commands: DisplayTemplateCommand[]
  inverseCommands: DisplayTemplateCommand[]
  beforeRevision: number
  afterRevision: number
  estimatedBytes: number
  coalesceKey?: string
  selectionKey?: string
  timestamp?: number
  coalesceBarrier: number
}

interface PendingDisplayTemplateTransaction {
  templateBefore: DisplayTemplate
  commands: DisplayTemplateCommand[]
  inverseCommands: DisplayTemplateCommand[]
}

export interface DisplayTemplateHistoryState {
  template: DisplayTemplate
  past: DisplayTemplateHistoryEntry[]
  future: DisplayTemplateHistoryEntry[]
  currentRevision: number
  savedRevision: number
  nextRevision: number
  estimatedBytes: number
  limits: DisplayTemplateHistoryLimits
  transaction?: PendingDisplayTemplateTransaction
  coalesceBarrier: number
}

export interface DispatchDisplayTemplateCommandOptions {
  typing?: {
    regionId: string
    selectionKey: string
    timestamp?: number
  }
}

const DEFAULT_LIMITS: DisplayTemplateHistoryLimits = {
  maxEntries: DISPLAY_TEMPLATE_HISTORY_MAX_ENTRIES,
  maxBytes: DISPLAY_TEMPLATE_HISTORY_MAX_BYTES
}

function estimateEntryBytes(
  commands: DisplayTemplateCommand[],
  inverseCommands: DisplayTemplateCommand[]
): number {
  return (JSON.stringify(commands).length + JSON.stringify(inverseCommands).length) * 2
}

function trimPast(
  past: DisplayTemplateHistoryEntry[],
  limits: DisplayTemplateHistoryLimits
): { past: DisplayTemplateHistoryEntry[]; estimatedBytes: number } {
  const next = [...past]
  let estimatedBytes = next.reduce((sum, entry) => sum + entry.estimatedBytes, 0)
  while (next.length > 1 && (next.length > limits.maxEntries || estimatedBytes > limits.maxBytes)) {
    estimatedBytes -= next.shift()?.estimatedBytes ?? 0
  }
  return { past: next, estimatedBytes }
}

export function createDisplayTemplateHistoryState(
  template: DisplayTemplate,
  limits: Partial<DisplayTemplateHistoryLimits> = {}
): DisplayTemplateHistoryState {
  return {
    template,
    past: [],
    future: [],
    currentRevision: 0,
    savedRevision: 0,
    nextRevision: 1,
    estimatedBytes: 0,
    limits: { ...DEFAULT_LIMITS, ...limits },
    coalesceBarrier: 0
  }
}

export function isDisplayTemplateHistoryDirty(state: DisplayTemplateHistoryState): boolean {
  return state.currentRevision !== state.savedRevision
}

function appendEntry(
  state: DisplayTemplateHistoryState,
  entry: DisplayTemplateHistoryEntry,
  template: DisplayTemplate
): DisplayTemplateHistoryState {
  const trimmed = trimPast([...state.past, entry], state.limits)
  return {
    ...state,
    template,
    past: trimmed.past,
    future: [],
    currentRevision: entry.afterRevision,
    nextRevision: entry.afterRevision + 1,
    estimatedBytes: trimmed.estimatedBytes
  }
}

export function dispatchDisplayTemplateCommand(
  state: DisplayTemplateHistoryState,
  command: DisplayTemplateCommand,
  options: DispatchDisplayTemplateCommandOptions = {}
): DisplayTemplateHistoryState {
  if (state.transaction) return updateDisplayTemplateTransaction(state, command)
  const template = applyDisplayTemplateCommand(state.template, command)
  if (template === state.template) return state
  const inverse = invertDisplayTemplateCommand(command, state.template)
  const timestamp = options.typing?.timestamp ?? Date.now()
  const coalesceKey = options.typing?.regionId
  const previous = state.past[state.past.length - 1]
  const canCoalesce =
    previous !== undefined &&
    coalesceKey !== undefined &&
    previous.coalesceKey === coalesceKey &&
    previous.selectionKey === options.typing?.selectionKey &&
    previous.coalesceBarrier === state.coalesceBarrier &&
    state.currentRevision !== state.savedRevision &&
    timestamp - (previous.timestamp ?? 0) <= DISPLAY_TEMPLATE_TYPING_COALESCE_MS

  if (canCoalesce) {
    const commands = [...previous.commands, command]
    const inverseCommands = [inverse, ...previous.inverseCommands]
    const replacement: DisplayTemplateHistoryEntry = {
      ...previous,
      commands,
      inverseCommands,
      afterRevision: state.nextRevision,
      timestamp,
      estimatedBytes: estimateEntryBytes(commands, inverseCommands)
    }
    const trimmed = trimPast([...state.past.slice(0, -1), replacement], state.limits)
    return {
      ...state,
      template,
      past: trimmed.past,
      future: [],
      currentRevision: state.nextRevision,
      nextRevision: state.nextRevision + 1,
      estimatedBytes: trimmed.estimatedBytes
    }
  }

  const entry: DisplayTemplateHistoryEntry = {
    commands: [command],
    inverseCommands: [inverse],
    beforeRevision: state.currentRevision,
    afterRevision: state.nextRevision,
    estimatedBytes: estimateEntryBytes([command], [inverse]),
    ...(coalesceKey === undefined
      ? {}
      : {
          coalesceKey,
          selectionKey: options.typing?.selectionKey,
          timestamp
        }),
    coalesceBarrier: state.coalesceBarrier
  }
  return appendEntry(state, entry, template)
}

export function breakDisplayTemplateTypingCoalescing(
  state: DisplayTemplateHistoryState
): DisplayTemplateHistoryState {
  return { ...state, coalesceBarrier: state.coalesceBarrier + 1 }
}

export function beginDisplayTemplateTransaction(
  state: DisplayTemplateHistoryState
): DisplayTemplateHistoryState {
  if (state.transaction) return state
  return {
    ...breakDisplayTemplateTypingCoalescing(state),
    transaction: {
      templateBefore: state.template,
      commands: [],
      inverseCommands: []
    }
  }
}

export function updateDisplayTemplateTransaction(
  state: DisplayTemplateHistoryState,
  command: DisplayTemplateCommand
): DisplayTemplateHistoryState {
  if (!state.transaction) return dispatchDisplayTemplateCommand(state, command)
  const template = applyDisplayTemplateCommand(state.template, command)
  if (template === state.template) return state
  return {
    ...state,
    template,
    transaction: {
      ...state.transaction,
      commands: [...state.transaction.commands, command],
      inverseCommands: [
        invertDisplayTemplateCommand(command, state.template),
        ...state.transaction.inverseCommands
      ]
    }
  }
}

export function commitDisplayTemplateTransaction(
  state: DisplayTemplateHistoryState
): DisplayTemplateHistoryState {
  const transaction = state.transaction
  if (!transaction) return state
  if (transaction.commands.length === 0) {
    return { ...state, transaction: undefined }
  }
  const entry: DisplayTemplateHistoryEntry = {
    commands: transaction.commands,
    inverseCommands: transaction.inverseCommands,
    beforeRevision: state.currentRevision,
    afterRevision: state.nextRevision,
    estimatedBytes: estimateEntryBytes(transaction.commands, transaction.inverseCommands),
    coalesceBarrier: state.coalesceBarrier
  }
  const withoutTransaction = { ...state, transaction: undefined }
  return appendEntry(withoutTransaction, entry, state.template)
}

export function cancelDisplayTemplateTransaction(
  state: DisplayTemplateHistoryState
): DisplayTemplateHistoryState {
  const transaction = state.transaction
  if (!transaction) return state
  return {
    ...state,
    template: transaction.templateBefore,
    transaction: undefined
  }
}

export function undoDisplayTemplateHistory(
  input: DisplayTemplateHistoryState
): DisplayTemplateHistoryState {
  const state = commitDisplayTemplateTransaction(input)
  const entry = state.past[state.past.length - 1]
  if (!entry) return state
  const template = entry.inverseCommands.reduce(applyDisplayTemplateCommand, state.template)
  const past = state.past.slice(0, -1)
  return {
    ...breakDisplayTemplateTypingCoalescing(state),
    template,
    past,
    future: [entry, ...state.future],
    currentRevision: entry.beforeRevision,
    estimatedBytes: past.reduce((sum, candidate) => sum + candidate.estimatedBytes, 0)
  }
}

export function redoDisplayTemplateHistory(
  input: DisplayTemplateHistoryState
): DisplayTemplateHistoryState {
  const state = commitDisplayTemplateTransaction(input)
  const entry = state.future[0]
  if (!entry) return state
  const template = entry.commands.reduce(applyDisplayTemplateCommand, state.template)
  const trimmed = trimPast([...state.past, entry], state.limits)
  return {
    ...breakDisplayTemplateTypingCoalescing(state),
    template,
    past: trimmed.past,
    future: state.future.slice(1),
    currentRevision: entry.afterRevision,
    estimatedBytes: trimmed.estimatedBytes
  }
}

export function saveDisplayTemplateRevision(
  state: DisplayTemplateHistoryState
): DisplayTemplateHistoryState {
  return {
    ...state,
    savedRevision: state.currentRevision,
    coalesceBarrier: state.coalesceBarrier + 1
  }
}

/** Reset session history onto a new working template (open/switch). */
export function resetDisplayTemplateHistory(
  template: DisplayTemplate,
  limits?: Partial<DisplayTemplateHistoryLimits>
): DisplayTemplateHistoryState {
  return createDisplayTemplateHistoryState(template, limits)
}
