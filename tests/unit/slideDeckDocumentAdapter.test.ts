import type { DocumentSessionRecord } from '../../src/shared/documentSession'
import {
  getSlideDeckBaselineUpdatedAt,
  getSlideDeckConflictMessage,
  getSlideDeckForSession,
  isRecoveredSlideDeck,
  slideDeckSessionResourceRef,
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
import { createStarterNativeDeckContent } from '../../src/shared/slideDocuments'
import { useSlideStore } from '../../src/renderer/src/stores/slideStore'
import {
  persistDeck,
  saveSlideDeckDocumentSession
} from '../../src/renderer/src/documents/slideDeckDocumentSave'
import type { SlideInfo } from '../../src/shared/types'

describe('slideDeckDocumentAdapter (VRS-200)', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  beforeEach(() => {
    ;(global as unknown as { window: unknown }).window = {
      api: {
        slides: {
          getById: jest.fn(),
          create: jest.fn(),
          update: jest.fn()
        }
      }
    }
    resetSlideDeckDocumentSessions()
    resetSlideDeckDocumentController()
    useDocumentWorkspaceStore.getState().resetDocumentWorkspace()
  })

  it.each([
    '{',
    '{}',
    '[{}]',
    '{"type":"powerpoint","slides":[]}',
    '{"schemaVersion":999,"slides":[]}'
  ])('rejects invalid recovery %s', (payload) => {
    expect(hydrateSlideDeckRecoveryDraft('draft', payload, 'Draft')).toBe(false)
    expect(getSlideDeckForSession('draft')).toBeNull()
  })

  it.each(['[]', '[{"id":"s","text":"verse"}]', createStarterNativeDeckContent({ loop: false })])(
    'opens recovery detached and saves only into a new deck %#',
    async (payload) => {
      const sessionId = 'original'
      const store = useDocumentWorkspaceStore.getState()
      expect(hydrateSlideDeckRecoveryDraft(sessionId, payload, 'My draft')).toBe(true)
      await store.openDocument({
        kind: 'slide-deck',
        sessionId,
        unsavedToken: 'recovered-original'
      })
      const current = (): DocumentSessionRecord =>
        useDocumentWorkspaceStore.getState().sessions[sessionId]
      expect(current()).toMatchObject({ title: 'My draft', isDirty: true })
      expect(slideDeckSessionResourceRef(sessionId)).toBeNull()
      expect(await reloadSlideDeckDocumentSession(sessionId, () => true)).toBe(false)
      expect(window.api.slides.getById).not.toHaveBeenCalled()
      const draft = getSlideDeckForSession(sessionId)!
      expect(draft.content).toBe(payload)
      const save = (id: string): Promise<boolean> =>
        saveSlideDeckDocumentSession(sessionId, id, 'My draft', payload, jest.fn())
      expect(await save('original')).toBe(false)
      expect(window.api.slides.create).not.toHaveBeenCalled()
      jest.spyOn(useSlideStore.getState(), 'fetchSlides').mockResolvedValue()
      const create = jest
        .spyOn(window.api.slides, 'create')
        .mockResolvedValueOnce({ success: false })
        .mockResolvedValue({ success: true })
      expect(await save(draft.id)).toBe(false)
      expect(current().isDirty).toBe(true)
      expect(isRecoveredSlideDeck(sessionId)).toBe(true)
      const readCopy = jest
        .spyOn(window.api.slides, 'getById')
        .mockResolvedValueOnce({ success: true, data: draft })
        .mockImplementation(async () => ({
          success: true,
          data: { ...create.mock.calls[2][0], updatedAt: new Date(5000) }
        }))
      expect(await save(draft.id)).toBe(false)
      expect(current().isDirty).toBe(true)
      expect(isRecoveredSlideDeck(sessionId)).toBe(true)
      expect(await save(draft.id)).toBe(true)
      expect(window.api.slides.update).not.toHaveBeenCalled()
      const copy = create.mock.calls[2][0]
      expect(readCopy).toHaveBeenLastCalledWith(copy.id)
      expect(copy.id).not.toBe(sessionId)
      expect(copy.id).not.toBe(draft.id)
      expect(current()).toMatchObject({ resourceRef: { resourceId: copy.id }, isDirty: false })
      expect(isRecoveredSlideDeck(sessionId)).toBe(false)
      const baseline = getSlideDeckBaselineUpdatedAt(sessionId)!
      expect(baseline).toBe(5000)
      jest.spyOn(window.api.slides, 'update').mockResolvedValue({
        success: true,
        data: { ...copy, updatedAt: new Date(baseline + 1000) }
      })
      expect(await save(copy.id)).toBe(true)
      expect(window.api.slides.update).toHaveBeenCalledWith(
        copy.id,
        expect.objectContaining({ expectedUpdatedAtMs: baseline })
      )
      expect(create).toHaveBeenCalledTimes(3)
    }
  )

  it('protects unverified library revisions until an operator confirms a valid reload', async () => {
    const session = 'unverified'
    const deck = {
      id: 'deck',
      title: 'Library',
      content: '[]',
      createdAt: new Date(1000),
      updatedAt: new Date(2000)
    }
    jest.spyOn(window.api.slides, 'getById').mockResolvedValue({ success: true, data: deck })
    jest
      .spyOn(window.api.slides, 'getById')
      .mockResolvedValueOnce({ success: true, data: { ...deck, updatedAt: new Date(1001) } })
    await slideDeckDocumentAdapter.load(session, { kind: 'slide-deck', resourceId: 'deck' })
    expect(slideDeckDocumentAdapter.isDirty(session)).toBe(true)
    expect(
      await persistDeck('deck', getSlideDeckBaselineUpdatedAt(session), '[]', jest.fn(), session)
    ).toBeNull()
    expect(getSlideDeckConflictMessage(session)).toMatch(/Copy your edits/)
    expect(window.api.slides.update).not.toHaveBeenCalled()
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
