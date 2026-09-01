import {
  promptSlideDeckDocumentClose,
  registerSlideDeckClosePrompt,
  resetSlideDeckDocumentController
} from '../../src/renderer/src/documents/slideDeckDocumentController'

describe('slideDeckDocumentController (VRS-200)', () => {
  beforeEach(() => {
    resetSlideDeckDocumentController()
  })

  it('returns discarded when the session is clean', async () => {
    await expect(promptSlideDeckDocumentClose('sess-1', 'Deck', false)).resolves.toBe('discarded')
  })

  it('returns cancelled when dirty and no close prompt is registered', async () => {
    await expect(promptSlideDeckDocumentClose('sess-1', 'Deck', true)).resolves.toBe('cancelled')
  })

  it('delegates dirty close decisions to the registered prompt', async () => {
    registerSlideDeckClosePrompt(async () => 'cancelled')
    await expect(promptSlideDeckDocumentClose('sess-1', 'Deck', true)).resolves.toBe('cancelled')
  })
})
