import {
  closeAllDirtyDocumentSessions,
  reconcileDocumentWorkspace
} from '../../src/renderer/src/workspace/reconcileDocumentWorkspace'
import { useDocumentWorkspaceStore } from '../../src/renderer/src/stores/documentWorkspaceStore'

jest.mock('../../src/renderer/src/workspace/documentPanelDock', () => ({
  revealDocumentPanel: jest.fn(),
  focusDocumentPanel: jest.fn()
}))

describe('reconcileDocumentWorkspace', () => {
  beforeEach(() => {
    useDocumentWorkspaceStore.setState({
      sessions: {},
      activeSessionId: null,
      sessionSnapshot: { schemaVersion: 1, descriptors: [] }
    })
  })

  it('returns empty result when layout has no document sessions', async () => {
    const result = await reconcileDocumentWorkspace({ layoutSnapshot: null })
    expect(result.restoredSessionIds).toEqual([])
    expect(result.placeholderSessionIds).toEqual([])
    expect(result.skippedBindings).toBe(0)
  })

  it('blocks closeAllDirtyDocumentSessions when user cancels', async () => {
    const sessionId = 'sess-dirty' as const
    useDocumentWorkspaceStore.setState({
      sessions: {
        [sessionId]: {
          id: sessionId,
          kind: 'song',
          title: 'Draft',
          resourceRef: { kind: 'song', resourceId: undefined, unsavedToken: 'tok' },
          lifecycle: 'ready',
          isDirty: true,
          isActive: true,
          openedAtMs: 1,
          lastFocusedAtMs: 1,
          commands: { canSave: true, canDiscard: true, canClose: true }
        }
      },
      activeSessionId: sessionId,
      sessionSnapshot: { schemaVersion: 1, descriptors: [] },
      requestClose: jest.fn().mockResolvedValue('cancelled'),
      finalizeClose: jest.fn()
    })
    const allowed = await closeAllDirtyDocumentSessions()
    expect(allowed).toBe(false)
  })
})
