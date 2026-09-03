import { useCallback, useMemo, useState } from 'react'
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
  markSaved: () => void
}

export function useSongEditorHistory(initial: SongEditorDocument): SongEditorHistoryApi {
  const [state, setState] = useState<SongEditorHistoryState>(() => createSongEditorHistory(initial))
  const [lastConflicts, setLastConflicts] = useState<ApplySongEditorCommandResult['conflicts']>([])

  const dispatch = useCallback((command: SongEditorCommand): ApplySongEditorCommandResult => {
    let result: ApplySongEditorCommandResult | null = null
    setState((current) => {
      result = applySongEditorCommand(current.present, command)
      if (
        result.conflicts.length > 0 &&
        (command.type === 'replace_line_text' || command.type === 'apply_bulk_lyrics') &&
        command.resolveConflicts === 'block'
      ) {
        return current
      }
      return commitSongEditorDocument(current, result.doc)
    })
    const resolved = result!
    setLastConflicts(resolved.conflicts)
    return resolved
  }, [])

  const replaceDocument = useCallback((doc: SongEditorDocument) => {
    setState(createSongEditorHistory(doc))
    setLastConflicts([])
  }, [])

  const undo = useCallback(() => {
    setState(undoSongEditorHistory)
    setLastConflicts([])
  }, [])

  const redo = useCallback(() => {
    setState(redoSongEditorHistory)
    setLastConflicts([])
  }, [])

  const markSaved = useCallback(() => {
    setState(markSongEditorSaved)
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
