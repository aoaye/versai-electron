import { routeDocumentCommand } from '../../src/renderer/src/documents/commandRouter'
import { useDocumentWorkspaceStore } from '../../src/renderer/src/stores/documentWorkspaceStore'
import {
  fakeSongResetSessions,
  fakeSongMarkUndoAvailable,
  fakeSongSetCloseDecision
} from '../../src/renderer/src/documents/fake/fakeSongAdapter'
import { fakeSlideDeckResetSessions } from '../../src/renderer/src/documents/fake/fakeSlideDeckAdapter'
import {
  createFakeDocumentAdapterRegistry,
  setDocumentAdapterRegistryForTests
} from '../../src/renderer/src/documents/registry'

describe('documentCommandRouter (VRS-198)', () => {
  beforeEach(() => {
    setDocumentAdapterRegistryForTests(createFakeDocumentAdapterRegistry())
    useDocumentWorkspaceStore.getState().resetDocumentWorkspace()
    fakeSongResetSessions()
    fakeSlideDeckResetSessions()
  })

  afterEach(() => {
    setDocumentAdapterRegistryForTests(null)
  })

  it('routes save/undo/redo to the active session only', async () => {
    const store = useDocumentWorkspaceStore.getState()
    const inactive = await store.openDocument({ kind: 'song', resourceId: 'inactive' })
    const active = await store.openDocument({ kind: 'song', resourceId: 'active' })
    store.setSessionDirty(inactive, true)
    store.setSessionDirty(active, true)
    fakeSongMarkUndoAvailable(active)

    expect(await routeDocumentCommand('save')).toBe(true)
    expect(useDocumentWorkspaceStore.getState().sessions[active]?.isDirty).toBe(false)
    expect(useDocumentWorkspaceStore.getState().sessions[inactive]?.isDirty).toBe(true)

    expect(await routeDocumentCommand('undo')).toBe(true)
    expect(await routeDocumentCommand('redo')).toBe(true)
  })

  it('does not close dirty active session when close resolves cancelled', async () => {
    const store = useDocumentWorkspaceStore.getState()
    const id = await store.openDocument({ kind: 'song', resourceId: 'keep-open' })
    store.setSessionDirty(id, true)
    fakeSongSetCloseDecision(id, 'cancelled')

    expect(await routeDocumentCommand('close')).toBe(false)
    expect(useDocumentWorkspaceStore.getState().sessions[id]).toBeDefined()
  })

  it('close-others leaves active session when a dirty peer cancels', async () => {
    const store = useDocumentWorkspaceStore.getState()
    const active = await store.openDocument({ kind: 'song', resourceId: 'active-peer' })
    const peer = await store.openDocument({ kind: 'slide-deck', resourceId: 'peer-deck' })
    store.focusSession(active)
    store.setSessionDirty(peer, true)

    expect(await routeDocumentCommand('close-others')).toBe(true)
    expect(useDocumentWorkspaceStore.getState().sessions[peer]).toBeDefined()
    expect(useDocumentWorkspaceStore.getState().sessions[active]).toBeDefined()
  })
})
