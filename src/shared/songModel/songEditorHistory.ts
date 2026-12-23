export interface SongEditorHistoryState {
  present: import('./editorTypes').SongEditorDocument
  past: import('./editorTypes').SongEditorDocument[]
  future: import('./editorTypes').SongEditorDocument[]
  savedFingerprint: string
}

export function fingerprintDocument(doc: import('./editorTypes').SongEditorDocument): string {
  return JSON.stringify({
    title: doc.title,
    artist: doc.artist,
    composer: doc.composer,
    tags: doc.tags,
    isFavorite: doc.isFavorite,
    structure: doc.structure
  })
}

export function createSongEditorHistory(
  initial: import('./editorTypes').SongEditorDocument
): SongEditorHistoryState {
  return {
    present: initial,
    past: [],
    future: [],
    savedFingerprint: fingerprintDocument(initial)
  }
}

export function isSongEditorHistoryDirty(state: SongEditorHistoryState): boolean {
  return fingerprintDocument(state.present) !== state.savedFingerprint
}

export function commitSongEditorDocument(
  state: SongEditorHistoryState,
  next: import('./editorTypes').SongEditorDocument
): SongEditorHistoryState {
  return {
    present: next,
    past: [...state.past, state.present],
    future: [],
    savedFingerprint: state.savedFingerprint
  }
}

export function undoSongEditorHistory(state: SongEditorHistoryState): SongEditorHistoryState {
  if (state.past.length === 0) return state
  const past = [...state.past]
  const previous = past.pop()!
  return {
    present: previous,
    past,
    future: [state.present, ...state.future],
    savedFingerprint: state.savedFingerprint
  }
}

export function redoSongEditorHistory(state: SongEditorHistoryState): SongEditorHistoryState {
  if (state.future.length === 0) return state
  const [next, ...rest] = state.future
  return {
    present: next!,
    past: [...state.past, state.present],
    future: rest,
    savedFingerprint: state.savedFingerprint
  }
}

export function markSongEditorSaved(
  state: SongEditorHistoryState,
  snapshot = state.present
): SongEditorHistoryState {
  return {
    ...state,
    savedFingerprint: fingerprintDocument(snapshot)
  }
}
