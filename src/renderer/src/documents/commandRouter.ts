/**
 * Active-document command routing (VRS-198).
 */

import type { DocumentCommand } from '../../../shared/documentSession'
import { getDocumentAdapter } from './registry'
import { useDocumentWorkspaceStore } from '../stores/documentWorkspaceStore'
import { finalizeDocumentSessionClose } from './documentSessionLifecycle'

export async function routeDocumentCommand(command: DocumentCommand): Promise<boolean> {
  const store = useDocumentWorkspaceStore.getState()
  const active = store.getActiveSession()
  if (!active) return false
  const adapter = getDocumentAdapter(active.kind)

  switch (command) {
    case 'save': {
      if (!active.commands.canSave) return false
      const ok = await adapter.save(active.id)
      if (!ok) return false
      store.setSessionDirty(active.id, false)
      store.refreshSessionCommands(active.id)
      return true
    }
    case 'close': {
      const decision = await store.requestClose(active.id)
      if (decision !== 'cancelled') finalizeDocumentSessionClose(active.id, decision)
      return decision !== 'cancelled'
    }
    case 'close-others': {
      const others = Object.keys(store.sessions).filter((id) => id !== active.id)
      for (const id of others) {
        const decision = await store.requestClose(id)
        if (decision !== 'cancelled') finalizeDocumentSessionClose(id, decision)
      }
      return true
    }
    case 'close-all': {
      for (const id of Object.keys(store.sessions)) {
        const decision = await store.requestClose(id)
        if (decision === 'cancelled') return false
        finalizeDocumentSessionClose(id, decision)
      }
      return true
    }
    case 'undo':
      if (!active.commands.canUndo) return false
      adapter.undo(active.id)
      store.refreshSessionCommands(active.id)
      return true
    case 'redo':
      if (!active.commands.canRedo) return false
      adapter.redo(active.id)
      store.refreshSessionCommands(active.id)
      return true
    default:
      return false
  }
}
