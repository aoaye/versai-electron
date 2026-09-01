import { routeDocumentCommand } from '../../src/renderer/src/documents/commandRouter'
import { useDocumentWorkspaceStore } from '../../src/renderer/src/stores/documentWorkspaceStore'
import {
  fakeSongResetSessions,
  fakeSongSetCloseDecision,
  fakeSongSetSaveFails,
  fakeSongGetTitle,
  fakeSongActiveSessionCount
} from '../../src/renderer/src/documents/fake/fakeSongAdapter'
import {
  fakeSlideDeckResetSessions,
  fakeSlideDeckSetCloseDecision,
  fakeSlideDeckActiveSessionCount
} from '../../src/renderer/src/documents/fake/fakeSlideDeckAdapter'
import {
  createFakeDocumentAdapterRegistry,
  setDocumentAdapterRegistryForTests
} from '../../src/renderer/src/documents/registry'
import { MIXED_DECK_RESOURCE_IDS, MIXED_SONG_RESOURCE_IDS } from '../helpers/documentFixtures'

function resetDocumentTestHarness(): void {
  setDocumentAdapterRegistryForTests(createFakeDocumentAdapterRegistry())
  useDocumentWorkspaceStore.getState().resetDocumentWorkspace()
  fakeSongResetSessions()
  fakeSlideDeckResetSessions()
}

describe('multi-document verification matrix (VRS-202)', () => {
  beforeEach(() => {
    resetDocumentTestHarness()
  })

  afterEach(() => {
    setDocumentAdapterRegistryForTests(null)
  })

  it('keeps mixed saved/unsaved song and deck sessions independent', async () => {
    const store = useDocumentWorkspaceStore.getState()
    const songSaved = await store.openDocument({
      kind: 'song',
      resourceId: MIXED_SONG_RESOURCE_IDS.savedA
    })
    const songDraft = await store.openDocument({
      kind: 'song',
      unsavedToken: MIXED_SONG_RESOURCE_IDS.unsavedToken
    })
    const deckNative = await store.openDocument({
      kind: 'slide-deck',
      resourceId: MIXED_DECK_RESOURCE_IDS.native
    })
    const deckImported = await store.openDocument({
      kind: 'slide-deck',
      resourceId: MIXED_DECK_RESOURCE_IDS.imported
    })

    store.setSessionDirty(songDraft, true)
    store.setSessionDirty(deckNative, true)
    store.refreshSessionCommands(deckNative)

    expect(Object.keys(useDocumentWorkspaceStore.getState().sessions)).toHaveLength(4)
    expect(useDocumentWorkspaceStore.getState().sessions[songSaved]?.isDirty).toBe(false)
    expect(useDocumentWorkspaceStore.getState().sessions[songDraft]?.isDirty).toBe(true)
    expect(useDocumentWorkspaceStore.getState().sessions[deckNative]?.isDirty).toBe(true)
    expect(useDocumentWorkspaceStore.getState().sessions[deckImported]?.isDirty).toBe(false)
    expect(fakeSongGetTitle(songSaved)).toBe(`Song ${MIXED_SONG_RESOURCE_IDS.savedA}`)
  })

  it('deduplicates duplicate open requests without overwriting dirty state', async () => {
    const store = useDocumentWorkspaceStore.getState()
    const first = await store.openDocument({ kind: 'song', resourceId: 'dup-song' })
    store.setSessionDirty(first, true)
    const second = await store.openDocument({ kind: 'song', resourceId: 'dup-song' })

    expect(second).toBe(first)
    expect(Object.keys(useDocumentWorkspaceStore.getState().sessions)).toHaveLength(1)
    expect(useDocumentWorkspaceStore.getState().sessions[first]?.isDirty).toBe(true)
  })

  it('preserves dirty state when save fails', async () => {
    const store = useDocumentWorkspaceStore.getState()
    const id = await store.openDocument({ kind: 'song', resourceId: 'fail-save' })
    store.setSessionDirty(id, true)
    fakeSongSetSaveFails(id, true)

    expect(await routeDocumentCommand('save')).toBe(false)
    expect(useDocumentWorkspaceStore.getState().sessions[id]?.isDirty).toBe(true)
  })

  it('cancels close-all when any dirty session cancels', async () => {
    const store = useDocumentWorkspaceStore.getState()
    const keep = await store.openDocument({ kind: 'song', resourceId: 'keep-a' })
    const cancel = await store.openDocument({ kind: 'slide-deck', resourceId: 'keep-b' })
    store.focusSession(keep)
    store.setSessionDirty(keep, true)
    store.setSessionDirty(cancel, true)
    fakeSongSetCloseDecision(keep, 'discarded')
    fakeSlideDeckSetCloseDecision(cancel, 'cancelled')

    expect(await routeDocumentCommand('close-all')).toBe(false)
    expect(useDocumentWorkspaceStore.getState().sessions[keep]).toBeUndefined()
    expect(useDocumentWorkspaceStore.getState().sessions[cancel]).toBeDefined()
  })

  it('close-others removes peers but keeps active session', async () => {
    const store = useDocumentWorkspaceStore.getState()
    const active = await store.openDocument({ kind: 'song', resourceId: 'active-close-others' })
    const peer = await store.openDocument({ kind: 'slide-deck', resourceId: 'peer-close-others' })
    store.focusSession(active)
    fakeSlideDeckSetCloseDecision(peer, 'discarded')

    expect(await routeDocumentCommand('close-others')).toBe(true)
    expect(useDocumentWorkspaceStore.getState().sessions[peer]).toBeUndefined()
    expect(useDocumentWorkspaceStore.getState().sessions[active]).toBeDefined()
  })

  it('releases adapter backing after repeated open/close cycles', async () => {
    const store = useDocumentWorkspaceStore.getState()
    for (let i = 0; i < 20; i += 1) {
      const id = await store.openDocument({ kind: 'song', resourceId: `cycle-${i}` })
      store.finalizeClose(id, 'discarded')
    }
    expect(Object.keys(useDocumentWorkspaceStore.getState().sessions)).toHaveLength(0)
    expect(fakeSongActiveSessionCount()).toBe(0)
    expect(fakeSlideDeckActiveSessionCount()).toBe(0)
  })

  it('bounds session snapshot size for many open descriptors', async () => {
    const store = useDocumentWorkspaceStore.getState()
    for (let i = 0; i < 12; i += 1) {
      await store.openDocument({ kind: 'song', resourceId: `snap-${i}` })
    }
    const json = JSON.stringify(store.buildSessionSnapshot())
    expect(json.length).toBeLessThan(16_384)
    expect(json).not.toMatch(/lyrics|deckContent/i)
  })
})
