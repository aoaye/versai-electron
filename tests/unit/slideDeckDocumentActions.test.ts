import {
  closeSlideDeckSessionsForResource,
  openSlideDeckDocumentFromLibrary
} from '../../src/renderer/src/documents/slideDeckDocumentActions'
import { resetSlideDeckDocumentSessions } from '../../src/renderer/src/documents/slideDeckDocumentAdapter'
import { resetSlideDeckDocumentController } from '../../src/renderer/src/documents/slideDeckDocumentController'
import { useDocumentWorkspaceStore } from '../../src/renderer/src/stores/documentWorkspaceStore'
import {
  focusDocumentPanel,
  revealDocumentPanel
} from '../../src/renderer/src/workspace/documentPanelDock'
import type { SlideInfo } from '../../src/shared/types'

jest.mock('../../src/renderer/src/workspace/documentPanelDock', () => ({
  revealDocumentPanel: jest.fn(),
  focusDocumentPanel: jest.fn(),
  updateDocumentPanelTitle: jest.fn(),
  closeDocumentPanel: jest.fn()
}))

describe('slideDeckDocumentActions (VRS-200)', () => {
  const deck: SlideInfo = {
    id: 'deck-1',
    title: 'Sunday Slides',
    content: '{}',
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01')
  }

  beforeEach(() => {
    ;(global as unknown as { window: unknown }).window = {
      api: {
        slides: {
          getById: jest.fn().mockResolvedValue({ success: true, data: deck })
        }
      }
    }
    resetSlideDeckDocumentSessions()
    resetSlideDeckDocumentController()
    useDocumentWorkspaceStore.getState().resetDocumentWorkspace()
    jest.clearAllMocks()
  })

  it('opens a new session and reveals the document panel', async () => {
    const sessionId = await openSlideDeckDocumentFromLibrary(deck)
    expect(sessionId).toBeTruthy()
    expect(revealDocumentPanel).toHaveBeenCalledWith(sessionId, 'slide-deck', deck.title)
    expect(focusDocumentPanel).toHaveBeenCalledWith(sessionId)
  })

  it('focuses an existing session for the same deck resource', async () => {
    const first = await openSlideDeckDocumentFromLibrary(deck)
    jest.clearAllMocks()
    const second = await openSlideDeckDocumentFromLibrary(deck)
    expect(second).toBe(first)
    expect(revealDocumentPanel).toHaveBeenCalledWith(first, 'slide-deck', deck.title)
    expect(focusDocumentPanel).toHaveBeenCalledWith(first)
  })

  it('closes slide-deck sessions when a deck resource is deleted', async () => {
    const sessionId = await openSlideDeckDocumentFromLibrary(deck)
    closeSlideDeckSessionsForResource(deck.id)
    expect(useDocumentWorkspaceStore.getState().sessions[sessionId]).toBeUndefined()
  })
})
