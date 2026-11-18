import {
  createDocumentController,
  type DocumentEditorSessionHandle
} from '../../../src/renderer/src/documents/createDocumentController'

function makeHandle(
  overrides: Partial<DocumentEditorSessionHandle> = {}
): DocumentEditorSessionHandle {
  return {
    save: jest.fn().mockResolvedValue(true),
    undo: jest.fn().mockReturnValue(true),
    redo: jest.fn().mockReturnValue(false),
    isDirty: jest.fn().mockReturnValue(false),
    getCommandState: jest.fn().mockReturnValue({
      canSave: false,
      canUndo: false,
      canRedo: false
    }),
    ...overrides
  }
}

describe('createDocumentController', () => {
  it('registers, retrieves, unregisters, and resets handles', () => {
    const controller = createDocumentController<DocumentEditorSessionHandle>()
    const handle = makeHandle()

    controller.registerHandle('sess-1', handle)
    expect(controller.getHandle('sess-1')).toBe(handle)

    controller.registerHandle('sess-1', null)
    expect(controller.getHandle('sess-1')).toBeNull()

    controller.registerHandle('sess-2', handle)
    controller.reset()
    expect(controller.getHandle('sess-2')).toBeNull()
  })

  it('handles close prompts cleanly for clean, dirty, and unregistered states', async () => {
    const controller = createDocumentController<DocumentEditorSessionHandle>()

    await expect(controller.promptClose('sess-1', 'Title', false)).resolves.toBe('discarded')
    await expect(controller.promptClose('sess-1', 'Title', true)).resolves.toBe('cancelled')

    const promptFn = jest.fn().mockResolvedValue('saved')
    controller.registerClosePrompt(promptFn)
    await expect(controller.promptClose('sess-1', 'Title', true)).resolves.toBe('saved')
    expect(promptFn).toHaveBeenCalledWith('sess-1', 'Title', true)

    controller.reset()
    await expect(controller.promptClose('sess-1', 'Title', true)).resolves.toBe('cancelled')
  })
})
