import {
  closeAllDirtyDocumentSessions,
  reconcileDocumentWorkspace
} from '../../src/renderer/src/workspace/reconcileDocumentWorkspace'
import { useDocumentWorkspaceStore } from '../../src/renderer/src/stores/documentWorkspaceStore'
import {
  fakeSongResetSessions,
  fakeSongSetCloseDecision,
  fakeSongSetResourceMissing
} from '../../src/renderer/src/documents/fake/fakeSongAdapter'
import {
  fakeSlideDeckResetSessions,
  fakeSlideDeckSetCloseDecision
} from '../../src/renderer/src/documents/fake/fakeSlideDeckAdapter'
import {
  createFakeDocumentAdapterRegistry,
  setDocumentAdapterRegistryForTests
} from '../../src/renderer/src/documents/registry'
import {
  dirtySongRecoveryEntry,
  mixedDocumentDescriptors,
  MIXED_SONG_RESOURCE_IDS
} from '../helpers/documentFixtures'

jest.mock('../../src/renderer/src/workspace/documentPanelDock', () => ({
  revealDocumentPanel: jest.fn(),
  focusDocumentPanel: jest.fn()
}))

describe('reconcileDocumentWorkspace', () => {
  beforeEach(() => {
    setDocumentAdapterRegistryForTests(createFakeDocumentAdapterRegistry())
    useDocumentWorkspaceStore.getState().resetDocumentWorkspace()
    fakeSongResetSessions()
    fakeSlideDeckResetSessions()
  })

  afterEach(() => {
    setDocumentAdapterRegistryForTests(null)
  })

  it('returns empty result when layout has no document sessions', async () => {
    const result = await reconcileDocumentWorkspace({ layoutSnapshot: null })
    expect(result.restoredSessionIds).toEqual([])
    expect(result.placeholderSessionIds).toEqual([])
    expect(result.skippedBindings).toBe(0)
  })

  it('restores layout descriptors with stable session ids', async () => {
    const sessionIds = ['sess-a', 'sess-b', 'sess-c', 'sess-d'] as const
    const result = await reconcileDocumentWorkspace({
      layoutSnapshot: {
        schemaVersion: 1,
        presetOrigin: 'custom',
        updatedAt: 1,
        dockview: { panels: {}, grid: {} },
        documentSessions: {
          schemaVersion: 1,
          descriptors: mixedDocumentDescriptors(sessionIds)
        }
      },
      activeDocumentSessionId: 'sess-b'
    })

    expect(result.restoredSessionIds).toEqual([...sessionIds])
    expect(result.placeholderSessionIds).toEqual([])
    expect(Object.keys(useDocumentWorkspaceStore.getState().sessions)).toHaveLength(4)
    expect(useDocumentWorkspaceStore.getState().activeSessionId).toBe('sess-b')
  })

  it('creates error placeholders for missing saved resources', async () => {
    fakeSongSetResourceMissing(MIXED_SONG_RESOURCE_IDS.savedA)
    const sessionIds = ['sess-missing', 'sess-ok', 'sess-c', 'sess-d'] as const
    const descriptors = mixedDocumentDescriptors(sessionIds)
    const result = await reconcileDocumentWorkspace({
      layoutSnapshot: {
        schemaVersion: 1,
        presetOrigin: 'custom',
        updatedAt: 1,
        dockview: { panels: {}, grid: {} },
        documentSessions: { schemaVersion: 1, descriptors }
      }
    })

    expect(result.placeholderSessionIds).toContain('sess-missing')
    expect(useDocumentWorkspaceStore.getState().sessions['sess-missing']?.lifecycle).toBe('error')
    expect(useDocumentWorkspaceStore.getState().sessions['sess-ok']?.lifecycle).toBe('ready')
  })

  it('opens dirty recovery-only sessions not present in layout', async () => {
    const recoveryOnlyId = 'sess-recovery-only'
    const result = await reconcileDocumentWorkspace({
      recoverySnapshot: {
        schemaVersion: 1,
        savedAt: 1,
        sessions: [dirtySongRecoveryEntry(recoveryOnlyId)]
      }
    })

    expect(result.restoredSessionIds).toContain(recoveryOnlyId)
    expect(useDocumentWorkspaceStore.getState().sessions[recoveryOnlyId]).toBeDefined()
  })

  it('reports corrupt drafts without substituting a clean library original or losing another draft', async () => {
    const failed = dirtySongRecoveryEntry('broken')
    failed.draft = { kind: 'song', title: 'Unfinished hymn', payload: '{' }
    const descriptors = mixedDocumentDescriptors(['broken', 'other', 'third', 'fourth'])
    const result = await reconcileDocumentWorkspace({
      layoutSnapshot: {
        schemaVersion: 1,
        presetOrigin: 'custom',
        updatedAt: 1,
        dockview: { panels: {}, grid: {} },
        documentSessions: { schemaVersion: 1, descriptors: [descriptors[0]] }
      },
      recoverySnapshot: {
        schemaVersion: 1,
        savedAt: 1,
        sessions: [failed, dirtySongRecoveryEntry('kept')]
      }
    })
    expect(result.failedDrafts).toEqual(['Unfinished hymn'])
    expect(result.restoredSessionIds).toEqual(['kept'])
    expect(useDocumentWorkspaceStore.getState().sessions.broken).toBeUndefined()
    expect(useDocumentWorkspaceStore.getState().sessions.kept.isDirty).toBe(true)
  })

  it('blocks closeAllDirtyDocumentSessions when user cancels', async () => {
    const store = useDocumentWorkspaceStore.getState()
    const sessionId = await store.openDocument({
      kind: 'song',
      unsavedToken: 'cancel-token'
    })
    store.setSessionDirty(sessionId, true)
    fakeSongSetCloseDecision(sessionId, 'cancelled')

    const allowed = await closeAllDirtyDocumentSessions()
    expect(allowed).toBe(false)
    expect(useDocumentWorkspaceStore.getState().sessions[sessionId]).toBeDefined()
  })

  it('closes all dirty sessions when every close resolves', async () => {
    const store = useDocumentWorkspaceStore.getState()
    const a = await store.openDocument({ kind: 'song', resourceId: 'close-a' })
    const b = await store.openDocument({ kind: 'slide-deck', resourceId: 'close-b' })
    store.setSessionDirty(a, true)
    store.setSessionDirty(b, true)
    fakeSongSetCloseDecision(a, 'discarded')
    fakeSlideDeckSetCloseDecision(b, 'discarded')

    const allowed = await closeAllDirtyDocumentSessions()
    expect(allowed).toBe(true)
    expect(Object.keys(useDocumentWorkspaceStore.getState().sessions)).toHaveLength(0)
  })
})
