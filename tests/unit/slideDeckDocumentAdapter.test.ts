import {
  getSlideDeckBaselineUpdatedAt,
  getSlideDeckConflictMessage,
  hydrateSlideDeckRecoveryDraft,
  reloadSlideDeckDocumentSession,
  resetSlideDeckDocumentSessions,
  slideDeckDocumentAdapter
} from '../../src/renderer/src/documents/slideDeckDocumentAdapter'
import {
  registerSlideDeckEditorHandle,
  resetSlideDeckDocumentController
} from '../../src/renderer/src/documents/slideDeckDocumentController'
import {
  isImportedSlideDeck,
  isNativeEditableSlideDeck
} from '../../src/renderer/src/documents/slideDeckDocumentUtils'
import { useDocumentWorkspaceStore } from '../../src/renderer/src/stores/documentWorkspaceStore'
import { persistDeck } from '../../src/renderer/src/documents/slideDeckDocumentSave'
import type { SlideInfo } from '../../src/shared/types'

describe('slideDeckDocumentAdapter (VRS-200)', () => {
  beforeEach(() => {
    ;(global as unknown as { window: unknown }).window = {
      api: {
        slides: {
          getById: jest.fn(),
          update: jest.fn()
        }
      }
    }
    resetSlideDeckDocumentSessions()
    resetSlideDeckDocumentController()
    useDocumentWorkspaceStore.getState().resetDocumentWorkspace()
  })

  it('protects recovered edits until an operator confirms a valid library reload', async () => {
    const session = 'recovered'
    hydrateSlideDeckRecoveryDraft(session, '[]', 'My draft', 'deck')
    expect(slideDeckDocumentAdapter.isDirty(session)).toBe(true)
    expect(getSlideDeckConflictMessage(session)).toMatch(/Copy your edits/)
    expect(
      await persistDeck('deck', getSlideDeckBaselineUpdatedAt(session), '[]', jest.fn(), session)
    ).toBeNull()
    expect(window.api.slides.update).not.toHaveBeenCalled()
    const deck = {
      id: 'deck',
      title: 'Library',
      content: '[]',
      createdAt: new Date(1000),
      updatedAt: new Date(2000)
    }
    jest.spyOn(window.api.slides, 'getById').mockResolvedValue({ success: true, data: deck })
    expect(await reloadSlideDeckDocumentSession(session, () => false)).toBe(false)
    expect(getSlideDeckBaselineUpdatedAt(session)).toBeNull()
    expect(await reloadSlideDeckDocumentSession(session, () => true)).toBe(true)
    expect(getSlideDeckBaselineUpdatedAt(session)).toBe(2000)
    expect(getSlideDeckConflictMessage(session)).toBeNull()
    expect(slideDeckDocumentAdapter.isDirty(session)).toBe(false)
    jest.spyOn(window.api.slides, 'update').mockResolvedValue({ success: true, data: deck })
    expect(await persistDeck('deck', 2000, '[]', jest.fn(), session)).toBeNull()
    expect(getSlideDeckBaselineUpdatedAt(session)).toBe(2000)
  })

  it('loads missing decks into error lifecycle data', async () => {
    jest.spyOn(window.api.slides, 'getById').mockResolvedValue({
      success: false,
      error: { message: 'not found' }
    })

    const loaded = await slideDeckDocumentAdapter.load('sess-missing', {
      kind: 'slide-deck',
      resourceId: 'deck-1'
    })
    expect(loaded.title).toBe('Missing Deck')
    expect(loaded.errorMessage).toBeDefined()
  })

  it('classifies native vs imported decks', () => {
    const native: SlideInfo = {
      id: 'd1',
      title: 'Native',
      content: JSON.stringify({ slides: [] }),
      createdAt: new Date(),
      updatedAt: new Date()
    }
    const imported: SlideInfo = {
      id: 'd2',
      title: 'Imported',
      content: JSON.stringify({ type: 'powerpoint', slides: [] }),
      createdAt: new Date(),
      updatedAt: new Date()
    }
    expect(isNativeEditableSlideDeck(native)).toBe(true)
    expect(isImportedSlideDeck(imported)).toBe(true)
  })

  it('stores baseline updatedAt when loading a saved deck', async () => {
    const updatedAt = new Date('2026-02-01T12:00:00Z')
    jest.spyOn(window.api.slides, 'getById').mockResolvedValue({
      success: true,
      data: {
        id: 'deck-1',
        title: 'Deck',
        content: '{}',
        createdAt: new Date(),
        updatedAt
      }
    })
    await slideDeckDocumentAdapter.load('sess-baseline', {
      kind: 'slide-deck',
      resourceId: 'deck-1'
    })
    expect(getSlideDeckBaselineUpdatedAt('sess-baseline')).toBe(updatedAt.getTime())
  })

  it('routes save/undo through registered editor handles for native sessions', async () => {
    jest.spyOn(window.api.slides, 'getById').mockResolvedValue({
      success: true,
      data: {
        id: 'deck-1',
        title: 'Deck',
        content: '{}',
        createdAt: new Date(),
        updatedAt: new Date()
      }
    })
    await slideDeckDocumentAdapter.load('sess-handle', {
      kind: 'slide-deck',
      resourceId: 'deck-1'
    })

    registerSlideDeckEditorHandle('sess-handle', {
      save: async () => true,
      undo: () => true,
      redo: () => false,
      isDirty: () => true,
      getCommandState: () => ({ canSave: true, canUndo: true, canRedo: false })
    })

    expect(slideDeckDocumentAdapter.getCommandState('sess-handle').canUndo).toBe(true)
    expect(await slideDeckDocumentAdapter.save('sess-handle')).toBe(true)
    expect(slideDeckDocumentAdapter.undo('sess-handle')).toBe(true)
  })

  it('disables save/undo for imported read-only sessions', async () => {
    jest.spyOn(window.api.slides, 'getById').mockResolvedValue({
      success: true,
      data: {
        id: 'deck-2',
        title: 'Imported',
        content: JSON.stringify({ type: 'powerpoint', slides: [] }),
        createdAt: new Date(),
        updatedAt: new Date()
      }
    })
    await slideDeckDocumentAdapter.load('sess-imported', {
      kind: 'slide-deck',
      resourceId: 'deck-2'
    })

    expect(slideDeckDocumentAdapter.getCommandState('sess-imported')).toEqual({
      canSave: false,
      canUndo: false,
      canRedo: false
    })
    expect(slideDeckDocumentAdapter.isDirty('sess-imported')).toBe(false)
  })
})
