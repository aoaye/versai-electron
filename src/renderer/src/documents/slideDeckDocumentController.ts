/**
 * Per-session Slide Deck Editor handles and close prompts (VRS-200).
 */

import type { DocumentCloseDecision, DocumentSessionId } from '../../../shared/documentSession'
import {
  createDocumentController,
  type DocumentClosePromptFn,
  type DocumentEditorSessionHandle
} from './createDocumentController'

export type SlideDeckEditorSessionHandle = DocumentEditorSessionHandle

const controller = createDocumentController<SlideDeckEditorSessionHandle>()

export function registerSlideDeckEditorHandle(
  sessionId: DocumentSessionId,
  handle: SlideDeckEditorSessionHandle | null
): void {
  controller.registerHandle(sessionId, handle)
}

export function getSlideDeckEditorHandle(
  sessionId: DocumentSessionId
): SlideDeckEditorSessionHandle | null {
  return controller.getHandle(sessionId)
}

export function registerSlideDeckClosePrompt(fn: DocumentClosePromptFn | null): void {
  controller.registerClosePrompt(fn)
}

export async function promptSlideDeckDocumentClose(
  sessionId: DocumentSessionId,
  title: string,
  isDirty: boolean
): Promise<DocumentCloseDecision> {
  return controller.promptClose(sessionId, title, isDirty)
}

export function resetSlideDeckDocumentController(): void {
  controller.reset()
}
