/**
 * Per-session Song Editor handles and close prompts (VRS-199).
 */

import type { DocumentCloseDecision, DocumentSessionId } from '../../../shared/documentSession'
import {
  createDocumentController,
  type DocumentClosePromptFn,
  type DocumentEditorSessionHandle
} from './createDocumentController'

export type SongEditorSessionHandle = DocumentEditorSessionHandle

const controller = createDocumentController<SongEditorSessionHandle>()

export function registerSongEditorHandle(
  sessionId: DocumentSessionId,
  handle: SongEditorSessionHandle | null
): void {
  controller.registerHandle(sessionId, handle)
}

export function getSongEditorHandle(sessionId: DocumentSessionId): SongEditorSessionHandle | null {
  return controller.getHandle(sessionId)
}

export function registerSongClosePrompt(fn: DocumentClosePromptFn | null): void {
  controller.registerClosePrompt(fn)
}

export async function promptSongDocumentClose(
  sessionId: DocumentSessionId,
  title: string,
  isDirty: boolean
): Promise<DocumentCloseDecision> {
  return controller.promptClose(sessionId, title, isDirty)
}

export function resetSongDocumentController(): void {
  controller.reset()
}
