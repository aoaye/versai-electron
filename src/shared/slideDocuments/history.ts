import { applyCommand, invertCommand, type DeckCommand } from './commands'
import type { NativeDeckDocument } from './types'

export const DECK_HISTORY_MAX_ENTRIES = 100
export const DECK_HISTORY_MAX_BYTES = 2 * 1024 * 1024
export const DECK_TYPING_COALESCE_MS = 800

export interface DeckHistoryLimits {
  maxEntries: number
  maxBytes: number
}

export interface DeckHistoryEntry {
  commands: DeckCommand[]
  inverseCommands: DeckCommand[]
  beforeRevision: number
  afterRevision: number
  estimatedBytes: number
  coalesceKey?: string
  selectionKey?: string
  timestamp?: number
  coalesceBarrier: number
}

interface PendingDeckTransaction {
  documentBefore: NativeDeckDocument
  commands: DeckCommand[]
  inverseCommands: DeckCommand[]
}

export interface DeckHistoryState {
  document: NativeDeckDocument
  past: DeckHistoryEntry[]
  future: DeckHistoryEntry[]
  currentRevision: number
  savedRevision: number
  nextRevision: number
  estimatedBytes: number
  limits: DeckHistoryLimits
  transaction?: PendingDeckTransaction
  coalesceBarrier: number
}

export interface DispatchDeckCommandOptions {
  typing?: {
    elementId: string
    selectionKey: string
    timestamp?: number
  }
}

const DEFAULT_LIMITS: DeckHistoryLimits = {
  maxEntries: DECK_HISTORY_MAX_ENTRIES,
  maxBytes: DECK_HISTORY_MAX_BYTES
}

function estimateEntryBytes(commands: DeckCommand[], inverseCommands: DeckCommand[]): number {
  return (JSON.stringify(commands).length + JSON.stringify(inverseCommands).length) * 2
}

function trimPast(
  past: DeckHistoryEntry[],
  limits: DeckHistoryLimits
): { past: DeckHistoryEntry[]; estimatedBytes: number } {
  const next = [...past]
  let estimatedBytes = next.reduce((sum, entry) => sum + entry.estimatedBytes, 0)
  // Always retain the newest entry so undo remains possible after an oversize commit.
  while (next.length > 1 && (next.length > limits.maxEntries || estimatedBytes > limits.maxBytes)) {
    estimatedBytes -= next.shift()?.estimatedBytes ?? 0
  }
  return { past: next, estimatedBytes }
}

export function createDeckHistoryState(
  document: NativeDeckDocument,
  limits: Partial<DeckHistoryLimits> = {}
): DeckHistoryState {
  return {
    document,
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

export function isDeckHistoryDirty(state: DeckHistoryState): boolean {
  return state.currentRevision !== state.savedRevision
}

function appendEntry(
  state: DeckHistoryState,
  entry: DeckHistoryEntry,
  document: NativeDeckDocument
): DeckHistoryState {
  const trimmed = trimPast([...state.past, entry], state.limits)
  return {
    ...state,
    document,
    past: trimmed.past,
    future: [],
    currentRevision: entry.afterRevision,
    nextRevision: entry.afterRevision + 1,
    estimatedBytes: trimmed.estimatedBytes
  }
}

export function dispatchDeckCommand(
  state: DeckHistoryState,
  command: DeckCommand,
  options: DispatchDeckCommandOptions = {}
): DeckHistoryState {
  if (state.transaction) return updateDeckTransaction(state, command)
  const document = applyCommand(state.document, command)
  if (document === state.document) return state
  const inverse = invertCommand(command, state.document)
  const timestamp = options.typing?.timestamp ?? Date.now()
  const coalesceKey = options.typing?.elementId
  const previous = state.past[state.past.length - 1]
  const canCoalesce =
    previous !== undefined &&
    coalesceKey !== undefined &&
    previous.coalesceKey === coalesceKey &&
    previous.selectionKey === options.typing?.selectionKey &&
    previous.coalesceBarrier === state.coalesceBarrier &&
    state.currentRevision !== state.savedRevision &&
    timestamp - (previous.timestamp ?? 0) <= DECK_TYPING_COALESCE_MS

  if (canCoalesce) {
    const commands = [...previous.commands, command]
    const inverseCommands = [inverse, ...previous.inverseCommands]
    const replacement: DeckHistoryEntry = {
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
      document,
      past: trimmed.past,
      future: [],
      currentRevision: state.nextRevision,
      nextRevision: state.nextRevision + 1,
      estimatedBytes: trimmed.estimatedBytes
    }
  }

  const entry: DeckHistoryEntry = {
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
  return appendEntry(state, entry, document)
}

export function breakDeckTypingCoalescing(state: DeckHistoryState): DeckHistoryState {
  return { ...state, coalesceBarrier: state.coalesceBarrier + 1 }
}

export function beginDeckTransaction(state: DeckHistoryState): DeckHistoryState {
  if (state.transaction) return state
  return {
    ...breakDeckTypingCoalescing(state),
    transaction: {
      documentBefore: state.document,
      commands: [],
      inverseCommands: []
    }
  }
}

export function updateDeckTransaction(
  state: DeckHistoryState,
  command: DeckCommand
): DeckHistoryState {
  if (!state.transaction) return dispatchDeckCommand(state, command)
  const document = applyCommand(state.document, command)
  if (document === state.document) return state
  return {
    ...state,
    document,
    transaction: {
      ...state.transaction,
      commands: [...state.transaction.commands, command],
      inverseCommands: [
        invertCommand(command, state.document),
        ...state.transaction.inverseCommands
      ]
    }
  }
}

export function commitDeckTransaction(state: DeckHistoryState): DeckHistoryState {
  const transaction = state.transaction
  if (!transaction) return state
  if (transaction.commands.length === 0) {
    return { ...state, transaction: undefined }
  }
  const entry: DeckHistoryEntry = {
    commands: transaction.commands,
    inverseCommands: transaction.inverseCommands,
    beforeRevision: state.currentRevision,
    afterRevision: state.nextRevision,
    estimatedBytes: estimateEntryBytes(transaction.commands, transaction.inverseCommands),
    coalesceBarrier: state.coalesceBarrier
  }
  const withoutTransaction = { ...state, transaction: undefined }
  return appendEntry(withoutTransaction, entry, state.document)
}

/** Discard an open transaction and restore the document from before it began. */
export function cancelDeckTransaction(state: DeckHistoryState): DeckHistoryState {
  const transaction = state.transaction
  if (!transaction) return state
  return {
    ...state,
    document: transaction.documentBefore,
    transaction: undefined
  }
}

export function undoDeckHistory(input: DeckHistoryState): DeckHistoryState {
  const state = commitDeckTransaction(input)
  const entry = state.past[state.past.length - 1]
  if (!entry) return state
  const document = entry.inverseCommands.reduce(applyCommand, state.document)
  const past = state.past.slice(0, -1)
  return {
    ...breakDeckTypingCoalescing(state),
    document,
    past,
    future: [entry, ...state.future],
    currentRevision: entry.beforeRevision,
    estimatedBytes: past.reduce((sum, candidate) => sum + candidate.estimatedBytes, 0)
  }
}

export function redoDeckHistory(input: DeckHistoryState): DeckHistoryState {
  const state = commitDeckTransaction(input)
  const entry = state.future[0]
  if (!entry) return state
  const document = entry.commands.reduce(applyCommand, state.document)
  const trimmed = trimPast([...state.past, entry], state.limits)
  return {
    ...breakDeckTypingCoalescing(state),
    document,
    past: trimmed.past,
    future: state.future.slice(1),
    currentRevision: entry.afterRevision,
    estimatedBytes: trimmed.estimatedBytes
  }
}

export function saveDeckRevision(
  state: DeckHistoryState,
  revision = state.currentRevision
): DeckHistoryState {
  return {
    ...state,
    savedRevision: revision,
    coalesceBarrier: state.coalesceBarrier + 1
  }
}
