import {
  boundDocumentRecoverySnapshot,
  createEmptyDocumentRecoverySnapshot,
  DOCUMENT_RECOVERY_MAX_BYTES
} from '../../src/shared/documentSessionRecovery'
import { useDocumentWorkspaceStore } from '../../src/renderer/src/stores/documentWorkspaceStore'
import {
  fakeSongResetSessions,
  fakeSongActiveSessionCount
} from '../../src/renderer/src/documents/fake/fakeSongAdapter'
import { fakeSlideDeckResetSessions } from '../../src/renderer/src/documents/fake/fakeSlideDeckAdapter'
import {
  createFakeDocumentAdapterRegistry,
  setDocumentAdapterRegistryForTests
} from '../../src/renderer/src/documents/registry'

describe('document session performance bounds (VRS-202)', () => {
  beforeEach(() => {
    setDocumentAdapterRegistryForTests(createFakeDocumentAdapterRegistry())
    useDocumentWorkspaceStore.getState().resetDocumentWorkspace()
    fakeSongResetSessions()
    fakeSlideDeckResetSessions()
  })

  afterEach(() => {
    setDocumentAdapterRegistryForTests(null)
  })

  it('releases fake adapter sessions after close-all cycle', async () => {
    const store = useDocumentWorkspaceStore.getState()
    const ids: string[] = []
    for (let i = 0; i < 10; i += 1) {
      ids.push(await store.openDocument({ kind: 'song', resourceId: `perf-${i}` }))
    }
    expect(fakeSongActiveSessionCount()).toBe(10)

    for (const id of ids) {
      store.finalizeClose(id, 'discarded')
    }
    expect(fakeSongActiveSessionCount()).toBe(0)
    expect(Object.keys(useDocumentWorkspaceStore.getState().sessions)).toHaveLength(0)
  })

  it('bounds recovery snapshot payload for many dirty sessions', () => {
    const snapshot = boundDocumentRecoverySnapshot({
      ...createEmptyDocumentRecoverySnapshot(),
      savedAt: 1,
      sessions: Array.from({ length: 10 }, (_, i) => ({
        sessionId: `sess-${i}`,
        kind: 'song' as const,
        title: `Song ${i}`,
        isDirty: true,
        draft: {
          kind: 'song' as const,
          title: `Song ${i}`,
          payload: 'x'.repeat(1024)
        }
      }))
    })
    const payloadBytes = snapshot.sessions.reduce(
      (sum, entry) => sum + (entry.draft?.payload?.length ?? 0),
      0
    )
    expect(payloadBytes).toBeLessThanOrEqual(DOCUMENT_RECOVERY_MAX_BYTES)
    expect(snapshot.sessions.length).toBeLessThanOrEqual(8)
  })
})
