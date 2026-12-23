import { useLayoutEffect } from 'react'
import type { DocumentRecoveryDraft } from '../../../shared/documentSessionRecovery'

// Ownership follows the session across Dockview visibility and mount changes.
// Store an immutable revision reader, not the editor handle or its undo history.
const drafts = new Map<string, () => DocumentRecoveryDraft>()
const listeners = new Set<() => void>()

export function subscribeToDraftEdits(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function forgetDraft(id: string): void {
  drafts.delete(id)
}

export function readDraft(id: string): DocumentRecoveryDraft | undefined {
  return drafts.get(id)?.()
}

export function seedDraft(id: string, draft: DocumentRecoveryDraft): void {
  drafts.set(id, () => draft)
}

export function useRecoveryDraft(
  sessionId: string | undefined,
  dirty: boolean,
  serialize: () => DocumentRecoveryDraft
): void {
  useLayoutEffect(() => {
    if (!sessionId) return
    if (!dirty) return forgetDraft(sessionId)
    let cached: DocumentRecoveryDraft | undefined
    drafts.set(sessionId, () => (cached ??= serialize()))
    for (const listener of listeners) listener()
  }, [sessionId, dirty, serialize])
}
