import { useCallback, useMemo, useState } from 'react'
import {
  beginDisplayTemplateTransaction,
  breakDisplayTemplateTypingCoalescing,
  cancelDisplayTemplateTransaction,
  commitDisplayTemplateTransaction,
  createDisplayTemplateHistoryState,
  dispatchDisplayTemplateCommand,
  isDisplayTemplateHistoryDirty,
  redoDisplayTemplateHistory,
  resetDisplayTemplateHistory,
  saveDisplayTemplateRevision,
  undoDisplayTemplateHistory,
  updateDisplayTemplateTransaction,
  type DisplayTemplateCommand,
  type DisplayTemplateHistoryLimits,
  type DispatchDisplayTemplateCommandOptions,
  type DisplayTemplate
} from '../../../shared/displayTemplates'

export interface DisplayTemplateEditorHistory {
  template: DisplayTemplate
  isDirty: boolean
  canUndo: boolean
  canRedo: boolean
  historyEntryCount: number
  estimatedBytes: number
  dispatch: (
    command: DisplayTemplateCommand,
    options?: DispatchDisplayTemplateCommandOptions
  ) => void
  beginTransaction: () => void
  updateTransaction: (command: DisplayTemplateCommand) => void
  commitTransaction: () => void
  cancelTransaction: () => void
  breakTypingCoalescing: () => void
  undo: () => void
  redo: () => void
  saveRevision: () => void
  /** Replace the working template and clear undo stacks (open / switch). */
  reset: (template: DisplayTemplate) => void
}

export function useDisplayTemplateEditorHistory(
  initialTemplate: DisplayTemplate,
  limits?: Partial<DisplayTemplateHistoryLimits>
): DisplayTemplateEditorHistory {
  const [state, setState] = useState(() =>
    createDisplayTemplateHistoryState(initialTemplate, limits)
  )

  const dispatch = useCallback(
    (command: DisplayTemplateCommand, options?: DispatchDisplayTemplateCommandOptions): void => {
      setState((current) => dispatchDisplayTemplateCommand(current, command, options))
    },
    []
  )
  const beginTransaction = useCallback(() => {
    setState(beginDisplayTemplateTransaction)
  }, [])
  const updateTransaction = useCallback((command: DisplayTemplateCommand) => {
    setState((current) => updateDisplayTemplateTransaction(current, command))
  }, [])
  const commitTransaction = useCallback(() => {
    setState(commitDisplayTemplateTransaction)
  }, [])
  const cancelTransaction = useCallback(() => {
    setState(cancelDisplayTemplateTransaction)
  }, [])
  const breakTypingCoalescing = useCallback(() => {
    setState(breakDisplayTemplateTypingCoalescing)
  }, [])
  const undo = useCallback(() => {
    setState(undoDisplayTemplateHistory)
  }, [])
  const redo = useCallback(() => {
    setState(redoDisplayTemplateHistory)
  }, [])
  const saveRevision = useCallback(() => {
    setState(saveDisplayTemplateRevision)
  }, [])
  const reset = useCallback(
    (template: DisplayTemplate) => {
      setState(resetDisplayTemplateHistory(template, limits))
    },
    [limits]
  )

  return useMemo(
    () => ({
      template: state.template,
      isDirty: isDisplayTemplateHistoryDirty(state),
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
      saveRevision,
      reset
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
      saveRevision,
      reset
    ]
  )
}
