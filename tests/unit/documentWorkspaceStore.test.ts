import { useDocumentWorkspaceStore } from '../../src/renderer/src/stores/documentWorkspaceStore'
import {
  fakeSongResetSessions,
  fakeSongSetCloseDecision,
  fakeSongMarkUndoAvailable,
  fakeSongOpenResourceRef
} from '../../src/renderer/src/documents/fake/fakeSongAdapter'
import { fakeSlideDeckResetSessions } from '../../src/renderer/src/documents/fake/fakeSlideDeckAdapter'
import {
  createFakeDocumentAdapterRegistry,
  setDocumentAdapterRegistryForTests
} from '../../src/renderer/src/documents/registry'
import { documentPanelIdForSession } from '../../src/shared/documentSession'

describe('documentWorkspaceStore (VRS-198)', () => {
  beforeEach(() => {
    setDocumentAdapterRegistryForTests(createFakeDocumentAdapterRegistry())
    useDocumentWorkspaceStore.getState().resetDocumentWorkspace()
    fakeSongResetSessions()
    fakeSlideDeckResetSessions()
  })

  afterEach(() => {
    setDocumentAdapterRegistryForTests(null)
  })

  it('opens multiple fake sessions with independent state', async () => {
    const store = useDocumentWorkspaceStore.getState()
    const songA = await store.openDocument({ kind: 'song', resourceId: 'song-a' })
    const deckB = await store.openDocument({ kind: 'slide-deck', resourceId: 'deck-b' })

    expect(Object.keys(useDocumentWorkspaceStore.getState().sessions)).toHaveLength(2)
    expect(useDocumentWorkspaceStore.getState().sessions[songA]?.title).toBe('Song song-a')
    expect(useDocumentWorkspaceStore.getState().sessions[deckB]?.title).toBe('Deck deck-b')
    expect(useDocumentWorkspaceStore.getState().activeSessionId).toBe(deckB)
    expect(documentPanelIdForSession(songA)).toBe(`doc-${songA}`)
  })

  it('deduplicates saved resources and focuses the existing session', async () => {
    const store = useDocumentWorkspaceStore.getState()
    const first = await store.openDocument({ kind: 'song', resourceId: 'dup-1' })
    store.setSessionDirty(first, true)
    const second = await store.openDocument({ kind: 'song', resourceId: 'dup-1' })

    expect(second).toBe(first)
    expect(Object.keys(useDocumentWorkspaceStore.getState().sessions)).toHaveLength(1)
    expect(useDocumentWorkspaceStore.getState().sessions[first]?.isDirty).toBe(true)
    expect(useDocumentWorkspaceStore.getState().activeSessionId).toBe(first)
  })

  it('assigns stable unsaved tokens before first save', async () => {
    const store = useDocumentWorkspaceStore.getState()
    const token = 'draft-token-abc'
    const id = await store.openDocument({ kind: 'song', unsavedToken: token })
    const session = useDocumentWorkspaceStore.getState().sessions[id]
    expect(session?.resourceRef.unsavedToken).toBe(token)
    expect(session?.resourceRef.resourceId).toBeUndefined()
  })

  it('cancels dirty close without removing the session', async () => {
    const store = useDocumentWorkspaceStore.getState()
    const id = await store.openDocument({ kind: 'song', resourceId: 'dirty-song' })
    store.setSessionDirty(id, true)
    fakeSongSetCloseDecision(id, 'cancelled')

    const decision = await store.requestClose(id)
    expect(decision).toBe('cancelled')
    expect(useDocumentWorkspaceStore.getState().sessions[id]).toBeDefined()
    expect(useDocumentWorkspaceStore.getState().sessions[id]?.lifecycle).toBe('ready')
  })

  it('builds restorable session snapshot without editor payloads', async () => {
    const store = useDocumentWorkspaceStore.getState()
    const id = await store.openDocument({ kind: 'song', resourceId: 'snap-1' })
    store.focusSession(id)
    const snap = store.buildSessionSnapshot()
    expect(snap.schemaVersion).toBe(1)
    expect(snap.descriptors).toHaveLength(1)
    expect(snap.descriptors[0]).toMatchObject({
      sessionId: id,
      kind: 'song',
      resourceRef: fakeSongOpenResourceRef('snap-1')
    })
    expect(JSON.stringify(snap)).not.toMatch(/lyrics|slides|deckContent/i)
  })

  it('creates placeholder sessions for missing descriptors without throwing', () => {
    const store = useDocumentWorkspaceStore.getState()
    const id = store.createPlaceholderSession({
      schemaVersion: 1,
      sessionId: 'sess-missing-1',
      kind: 'song',
      title: 'Missing Song',
      resourceRef: { kind: 'song', resourceId: 'gone' },
      updatedAt: 1
    })
    expect(id).toBe('sess-missing-1')
    expect(useDocumentWorkspaceStore.getState().sessions[id]?.lifecycle).toBe('error')
    expect(useDocumentWorkspaceStore.getState().sessions[id]?.errorMessage).toMatch(/unavailable/i)
  })

  it('closes placeholder sessions without adapter backing', async () => {
    const store = useDocumentWorkspaceStore.getState()
    const id = store.createPlaceholderSession({
      schemaVersion: 1,
      sessionId: 'sess-placeholder-close',
      kind: 'song',
      title: 'Missing Song',
      resourceRef: { kind: 'song', resourceId: 'gone' },
      updatedAt: 1
    })
    const decision = await store.requestClose(id)
    expect(decision).toBe('discarded')
    store.finalizeClose(id, decision)
    expect(useDocumentWorkspaceStore.getState().sessions[id]).toBeUndefined()
  })

  it('tracks command state on the active session', async () => {
    const store = useDocumentWorkspaceStore.getState()
    const id = await store.openDocument({ kind: 'song', resourceId: 'cmd-1' })
    fakeSongMarkUndoAvailable(id)
    store.refreshSessionCommands(id)
    expect(useDocumentWorkspaceStore.getState().sessions[id]?.commands.canUndo).toBe(true)
  })
})
