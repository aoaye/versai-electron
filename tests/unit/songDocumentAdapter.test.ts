import {
  adoptSongSession,
  isSongSessionNew,
  resetSongDocumentSessions,
  songDocumentAdapter
} from '../../src/renderer/src/documents/songDocumentAdapter'
import {
  registerSongEditorHandle,
  resetSongDocumentController
} from '../../src/renderer/src/documents/songDocumentController'
import { useDocumentWorkspaceStore } from '../../src/renderer/src/stores/documentWorkspaceStore'

describe('songDocumentAdapter (VRS-199)', () => {
  beforeEach(() => {
    resetSongDocumentSessions()
    resetSongDocumentController()
    useDocumentWorkspaceStore.getState().resetDocumentWorkspace()
  })

  it('creates unsaved sessions with default title', async () => {
    const loaded = await songDocumentAdapter.load('sess-new', {
      kind: 'song',
      unsavedToken: 'draft-1'
    })
    expect(loaded.title).toBe('Untitled Song')
    expect(isSongSessionNew('sess-new')).toBe(true)
  })

  it('adopts resource identity after first save without changing session id', () => {
    adoptSongSession('sess-new', {
      id: 'song-new',
      title: 'Draft',
      artist: null,
      composer: null,
      lyrics: null,
      verseArrangement: null,
      isFavorite: false,
      createdAt: new Date(),
      updatedAt: new Date(),
      tags: [],
      latestVersionId: null
    })
    expect(isSongSessionNew('sess-new')).toBe(false)
  })

  it('routes undo/save through registered editor handles', async () => {
    registerSongEditorHandle('sess-handle', {
      save: async () => true,
      undo: () => true,
      redo: () => false,
      isDirty: () => true,
      getCommandState: () => ({ canSave: true, canUndo: true, canRedo: false })
    })
    expect(songDocumentAdapter.getCommandState('sess-handle').canUndo).toBe(true)
    expect(await songDocumentAdapter.save('sess-handle')).toBe(true)
    expect(songDocumentAdapter.undo('sess-handle')).toBe(true)
  })
})
