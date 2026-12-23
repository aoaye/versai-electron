import { useCallback, useMemo, useState } from 'react'
import {
  beginDeckTransaction,
  breakDeckTypingCoalescing,
  cancelDeckTransaction,
  commitDeckTransaction,
  createDeckHistoryState,
  dispatchDeckCommand,
  isDeckHistoryDirty,
  redoDeckHistory,
  saveDeckRevision,
  undoDeckHistory,
  updateDeckTransaction,
  type DeckCommand,
  type DeckHistoryLimits,
  type DispatchDeckCommandOptions
} from '../../../shared/slideDocuments'
import type { NativeDeckDocument } from '../../../shared/slideDocuments'

export interface DeckEditorHistory {
  document: NativeDeckDocument
  isDirty: boolean
  canUndo: boolean
  canRedo: boolean
  historyEntryCount: number
  estimatedBytes: number
  dispatch: (command: DeckCommand, options?: DispatchDeckCommandOptions) => void
  beginTransaction: () => void
  updateTransaction: (command: DeckCommand) => void
  commitTransaction: () => void
  cancelTransaction: () => void
  breakTypingCoalescing: () => void
  undo: () => void
  redo: () => void
  saveRevision: () => void
}

export function useDeckEditorHistory(
  initialDocument: NativeDeckDocument,
  limits?: Partial<DeckHistoryLimits>
): DeckEditorHistory {
  const [state, setState] = useState(() => createDeckHistoryState(initialDocument, limits))

  const dispatch = useCallback(
    (command: DeckCommand, options?: DispatchDeckCommandOptions): void => {
      setState((current) => dispatchDeckCommand(current, command, options))
    },
    []
  )
  const beginTransaction = useCallback(() => {
    setState(beginDeckTransaction)
  }, [])
  const updateTransaction = useCallback((command: DeckCommand) => {
    setState((current) => updateDeckTransaction(current, command))
  }, [])
  const commitTransaction = useCallback(() => {
    setState(commitDeckTransaction)
  }, [])
  const cancelTransaction = useCallback(() => {
    setState(cancelDeckTransaction)
  }, [])
  const breakTypingCoalescing = useCallback(() => {
    setState(breakDeckTypingCoalescing)
  }, [])
  const undo = useCallback(() => {
    setState(undoDeckHistory)
  }, [])
  const redo = useCallback(() => {
    setState(redoDeckHistory)
  }, [])
  const saveRevision = useCallback(() => {
    setState((current) => saveDeckRevision(current, state.currentRevision))
  }, [state.currentRevision])

  return useMemo(
    () => ({
      document: state.document,
      isDirty: isDeckHistoryDirty(state),
      canUndo: state.past.length > 0,
      canRedo: state.future.length > 0,
      historyEntryCount: state.past.length,
      estimatedBytes: state.estimatedBytes,
      dispatch,
      beginTransaction,
      updateTransaction,
      commitTransaction,
      cancelTransaction,
      breakTypingCoalescing,
      undo,
      redo,
      saveRevision
    }),
    [
      state,
      dispatch,
      beginTransaction,
      updateTransaction,
      commitTransaction,
      cancelTransaction,
      breakTypingCoalescing,
      undo,
      redo,
      saveRevision
    ]
  )
}
