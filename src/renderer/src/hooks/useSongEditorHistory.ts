import { useCallback, useMemo, useRef, useState } from 'react'
import {
  applySongEditorCommand,
  type ApplySongEditorCommandResult,
  type SongEditorCommand,
  type SongEditorDocument
} from '../../../shared/songModel'
import {
  commitSongEditorDocument,
  createSongEditorHistory,
  isSongEditorHistoryDirty,
  markSongEditorSaved,
  redoSongEditorHistory,
  undoSongEditorHistory,
  type SongEditorHistoryState
} from '../../../shared/songModel/songEditorHistory'

export interface SongEditorHistoryApi {
  document: SongEditorDocument
  isDirty: boolean
  canUndo: boolean
  canRedo: boolean
  lastConflicts: ApplySongEditorCommandResult['conflicts']
  dispatch: (command: SongEditorCommand) => ApplySongEditorCommandResult
  replaceDocument: (doc: SongEditorDocument) => void
  undo: () => void
  redo: () => void
  markSaved: (snapshot?: SongEditorDocument) => void
}

export function useSongEditorHistory(initial: SongEditorDocument): SongEditorHistoryApi {
  const [state, setState] = useState<SongEditorHistoryState>(() => createSongEditorHistory(initial))
  const stateRef = useRef<SongEditorHistoryState>(state)
  const [lastConflicts, setLastConflicts] = useState<ApplySongEditorCommandResult['conflicts']>([])

  const dispatch = useCallback((command: SongEditorCommand): ApplySongEditorCommandResult => {
    const current = stateRef.current
    const result = applySongEditorCommand(current.present, command)
    const blocked =
      result.conflicts.length > 0 &&
      (command.type === 'replace_line_text' || command.type === 'apply_bulk_lyrics') &&
      command.resolveConflicts === 'block'
    if (!blocked) {
      const next = commitSongEditorDocument(current, result.doc)
      stateRef.current = next
      setState(next)
    }
    setLastConflicts(result.conflicts)
    return result
  }, [])

  const replaceDocument = useCallback((doc: SongEditorDocument) => {
    const next = createSongEditorHistory(doc)
    stateRef.current = next
    setState(next)
    setLastConflicts([])
  }, [])

  const undo = useCallback(() => {
    const next = undoSongEditorHistory(stateRef.current)
    stateRef.current = next
    setState(next)
    setLastConflicts([])
  }, [])

  const redo = useCallback(() => {
    const next = redoSongEditorHistory(stateRef.current)
    stateRef.current = next
    setState(next)
    setLastConflicts([])
  }, [])

  const markSaved = useCallback((snapshot?: SongEditorDocument) => {
    const next = markSongEditorSaved(stateRef.current, snapshot)
    stateRef.current = next
    setState(next)
  }, [])

  return useMemo(
    () => ({
      document: state.present,
      isDirty: isSongEditorHistoryDirty(state),
      canUndo: state.past.length > 0,
      canRedo: state.future.length > 0,
      lastConflicts,
      dispatch,
      replaceDocument,
      undo,
      redo,
      markSaved
    }),
    [state, lastConflicts, dispatch, replaceDocument, undo, redo, markSaved]
  )
}
