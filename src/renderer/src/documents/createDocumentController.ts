import type {
  DocumentCloseDecision,
  DocumentCommandState,
  DocumentSessionId
} from '../../../shared/documentSession'

export interface DocumentEditorSessionHandle {
  save: () => Promise<boolean>
  undo: () => boolean
  redo: () => boolean
  isDirty: () => boolean
  getCommandState: () => DocumentCommandState
}

export type DocumentClosePromptFn = (
  sessionId: DocumentSessionId,
  title: string,
  isDirty: boolean
) => Promise<DocumentCloseDecision>

export interface DocumentController<THandle extends DocumentEditorSessionHandle> {
  registerHandle: (sessionId: DocumentSessionId, handle: THandle | null) => void
  getHandle: (sessionId: DocumentSessionId) => THandle | null
  registerClosePrompt: (fn: DocumentClosePromptFn | null) => void
  promptClose: (
    sessionId: DocumentSessionId,
    title: string,
    isDirty: boolean
  ) => Promise<DocumentCloseDecision>
  reset: () => void
}

export function createDocumentController<
  THandle extends DocumentEditorSessionHandle
>(): DocumentController<THandle> {
  const handles = new Map<DocumentSessionId, THandle>()
  let closePrompt: DocumentClosePromptFn | null = null

  return {
    registerHandle(sessionId, handle) {
      if (handle) handles.set(sessionId, handle)
      else handles.delete(sessionId)
    },
    getHandle(sessionId) {
      return handles.get(sessionId) ?? null
    },
    registerClosePrompt(fn) {
      closePrompt = fn
    },
    async promptClose(sessionId, title, isDirty) {
      if (!isDirty) return 'discarded'
      if (!closePrompt) return 'cancelled'
      return closePrompt(sessionId, title, isDirty)
    },
    reset() {
      handles.clear()
      closePrompt = null
    }
  }
}
