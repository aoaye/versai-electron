/**
 * Per-session Song Editor handles and close prompts (VRS-199).
 */

import type {
  DocumentCloseDecision,
  DocumentCommandState,
  DocumentSessionId
} from '../../../shared/documentSession'

export interface SongEditorSessionHandle {
  save: () => Promise<boolean>
  undo: () => boolean
  redo: () => boolean
  isDirty: () => boolean
  getCommandState: () => DocumentCommandState
}

const handles = new Map<DocumentSessionId, SongEditorSessionHandle>()

type ClosePromptFn = (
  sessionId: DocumentSessionId,
  title: string,
  isDirty: boolean
) => Promise<DocumentCloseDecision>

let closePrompt: ClosePromptFn | null = null

export function registerSongEditorHandle(
  sessionId: DocumentSessionId,
  handle: SongEditorSessionHandle | null
): void {
  if (handle) handles.set(sessionId, handle)
  else handles.delete(sessionId)
}

export function getSongEditorHandle(sessionId: DocumentSessionId): SongEditorSessionHandle | null {
  return handles.get(sessionId) ?? null
}

export function registerSongClosePrompt(fn: ClosePromptFn | null): void {
  closePrompt = fn
}

export async function promptSongDocumentClose(
  sessionId: DocumentSessionId,
  title: string,
  isDirty: boolean
): Promise<DocumentCloseDecision> {
  if (!isDirty) return 'discarded'
  if (!closePrompt) return 'cancelled'
  return closePrompt(sessionId, title, isDirty)
}

export function resetSongDocumentController(): void {
  handles.clear()
  closePrompt = null
}
