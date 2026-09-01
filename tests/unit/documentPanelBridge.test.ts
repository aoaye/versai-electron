import { requestDocumentPanelRemoval } from '../../src/renderer/src/workspace/documentPanelBridge'
import { useDocumentWorkspaceStore } from '../../src/renderer/src/stores/documentWorkspaceStore'
import {
  fakeSongResetSessions,
  fakeSongSetCloseDecision
} from '../../src/renderer/src/documents/fake/fakeSongAdapter'
import { documentPanelIdForSession } from '../../src/shared/documentSession'
import {
  createFakeDocumentAdapterRegistry,
  setDocumentAdapterRegistryForTests
} from '../../src/renderer/src/documents/registry'

describe('documentPanelBridge (VRS-198)', () => {
  beforeEach(() => {
    setDocumentAdapterRegistryForTests(createFakeDocumentAdapterRegistry())
    useDocumentWorkspaceStore.getState().resetDocumentWorkspace()
    fakeSongResetSessions()
  })

  afterEach(() => {
    setDocumentAdapterRegistryForTests(null)
  })

  it('blocks Dockview removal when dirty close is cancelled', async () => {
    const store = useDocumentWorkspaceStore.getState()
    const sessionId = await store.openDocument({ kind: 'song', resourceId: 'bridge-dirty' })
    store.setSessionDirty(sessionId, true)
    fakeSongSetCloseDecision(sessionId, 'cancelled')

    const panelId = documentPanelIdForSession(sessionId)
    const allowed = await requestDocumentPanelRemoval(panelId)
    expect(allowed).toBe(false)
    expect(useDocumentWorkspaceStore.getState().sessions[sessionId]).toBeDefined()
  })

  it('allows removal after discard decision', async () => {
    const store = useDocumentWorkspaceStore.getState()
    const sessionId = await store.openDocument({ kind: 'song', resourceId: 'bridge-clean' })
    fakeSongSetCloseDecision(sessionId, 'discarded')

    const panelId = documentPanelIdForSession(sessionId)
    const allowed = await requestDocumentPanelRemoval(panelId)
    expect(allowed).toBe(true)
    expect(useDocumentWorkspaceStore.getState().sessions[sessionId]).toBeUndefined()
  })

  it('passes through non-document panel ids', async () => {
    expect(await requestDocumentPanelRemoval('editor-viewer')).toBe(true)
  })
})
