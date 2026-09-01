/**
 * Per-session Slide Deck Editor handles and close prompts (VRS-200).
 */

import type {
  DocumentCloseDecision,
  DocumentCommandState,
  DocumentSessionId
} from '../../../shared/documentSession'

export interface SlideDeckEditorSessionHandle {
  save: () => Promise<boolean>
  undo: () => boolean
  redo: () => boolean
  isDirty: () => boolean
  getCommandState: () => DocumentCommandState
}

const handles = new Map<DocumentSessionId, SlideDeckEditorSessionHandle>()

type ClosePromptFn = (
  sessionId: DocumentSessionId,
  title: string,
  isDirty: boolean
) => Promise<DocumentCloseDecision>

let closePrompt: ClosePromptFn | null = null

export function registerSlideDeckEditorHandle(
  sessionId: DocumentSessionId,
  handle: SlideDeckEditorSessionHandle | null
): void {
  if (handle) handles.set(sessionId, handle)
  else handles.delete(sessionId)
}

export function getSlideDeckEditorHandle(
  sessionId: DocumentSessionId
): SlideDeckEditorSessionHandle | null {
  return handles.get(sessionId) ?? null
}

export function registerSlideDeckClosePrompt(fn: ClosePromptFn | null): void {
  closePrompt = fn
}

export async function promptSlideDeckDocumentClose(
  sessionId: DocumentSessionId,
  title: string,
  isDirty: boolean
): Promise<DocumentCloseDecision> {
  void sessionId
  if (!isDirty) return 'discarded'
  if (!closePrompt) return 'cancelled'
  return closePrompt(sessionId, title, isDirty)
}

export function resetSlideDeckDocumentController(): void {
  handles.clear()
  closePrompt = null
}
