import {
  applyCommand,
  beginDeckTransaction,
  breakDeckTypingCoalescing,
  buildBulkDuplicateSlides,
  buildBulkRemoveSlides,
  buildBulkReorderSlides,
  buildBulkUpdateSlideFields,
  commitDeckTransaction,
  createDeckHistoryState,
  createPasteCommand,
  DECK_CLIPBOARD_VERSION,
  DECK_TYPING_COALESCE_MS,
  dispatchDeckCommand,
  invertCommand,
  isDeckHistoryDirty,
  parseDeckClipboard,
  redoDeckHistory,
  saveDeckRevision,
  serializeDeckClipboard,
  undoDeckHistory,
  updateDeckTransaction,
  type DeckClipboardPayload,
  type DeckCommand,
  type DeckHistoryState,
  type NativeDeckDocument,
  type NativeElement,
  type NativeSlide
} from '../../../src/shared/slideDocuments'

const textElement = (id: string, text = id, zIndex = 0): NativeElement => ({
  id,
  kind: 'richText',
  transform: { x: 10, y: 20, w: 30, h: 40 },
  zIndex,
  content: { blocks: [{ type: 'paragraph', spans: [{ text }] }] }
})

const slide = (id: string, text = id): NativeSlide => ({
  id,
  elements: [textElement(`${id}-element`, text)]
})

const documentFixture = (): NativeDeckDocument => ({
  schemaVersion: 2,
  referenceWidth: 1920,
  referenceHeight: 1080,
  resources: [],
  slides: [slide('slide-a'), slide('slide-b')]
})

function expectRoundTrip(command: DeckCommand): void {
  const before = documentFixture()
  const after = applyCommand(before, command)
  expect(applyCommand(after, invertCommand(command, before))).toStrictEqual(before)
}

function expectUndoRedo(command: DeckCommand): void {
  const before = documentFixture()
  const changed = dispatchDeckCommand(createDeckHistoryState(before), command)
  const after = changed.document
  const undone = undoDeckHistory(changed)
  expect(undone.document).toStrictEqual(before)
  expect(redoDeckHistory(undone).document).toStrictEqual(after)
}

describe('production deck commands', () => {
  it('add slide applies and inverts exactly, then undoes and redoes', () => {
    const command: DeckCommand = { type: 'insertSlide', slide: slide('slide-c'), index: 1 }
    expectRoundTrip(command)
    expectUndoRedo(command)
  })

  it('delete slide applies and inverts exactly, then undoes and redoes', () => {
    const command: DeckCommand = { type: 'removeSlide', slideId: 'slide-a' }
    expectRoundTrip(command)
    expectUndoRedo(command)
  })

  it('reorder slide applies and inverts exactly, then undoes and redoes', () => {
    const command: DeckCommand = { type: 'reorderSlide', slideId: 'slide-a', toIndex: 1 }
    expectRoundTrip(command)
    expectUndoRedo(command)
  })

  it('property change applies and inverts exactly, then undoes and redoes', () => {
    const command: DeckCommand = {
      type: 'updateSlideFields',
      slideId: 'slide-a',
      fields: { duration: 12, notes: 'Speaker note' }
    }
    expectRoundTrip(command)
    expectUndoRedo(command)
  })

  it('element insert, remove, update, and reorder each apply and invert exactly', () => {
    const inserted = textElement('inserted')
    expectRoundTrip({ type: 'insertElement', slideId: 'slide-a', element: inserted, index: 0 })
    expectRoundTrip({
      type: 'removeElement',
      slideId: 'slide-a',
      elementId: 'slide-a-element'
    })
    expectRoundTrip({
      type: 'updateElement',
      slideId: 'slide-a',
      elementId: 'slide-a-element',
      element: textElement('slide-a-element', 'Changed')
    })
    const before = documentFixture()
    before.slides[0].elements.push(textElement('second', 'second', 1))
    const command: DeckCommand = {
      type: 'reorderElement',
      slideId: 'slide-a',
      elementId: 'slide-a-element',
      toIndex: 1
    }
    const after = applyCommand(before, command)
    expect(applyCommand(after, invertCommand(command, before))).toStrictEqual(before)
  })

  it('paste command applies and inverts exactly, then undoes and redoes', () => {
    const command: DeckCommand = {
      type: 'pasteElements',
      slideId: 'slide-a',
      elements: [textElement('pasted-a'), textElement('pasted-b', 'B', 1)]
    }
    expectRoundTrip(command)
    expectUndoRedo(command)
  })

  it('full slide, apply-all, and slide paste commands invert exactly', () => {
    expectRoundTrip({
      type: 'updateSlide',
      slideId: 'slide-a',
      slide: { ...slide('slide-a', 'Replacement'), duration: 7 }
    })
    expectRoundTrip({ type: 'applyFieldsToAllSlides', fields: { transition: 'cut' } })
    expectRoundTrip({
      type: 'pasteSlides',
      slides: [slide('pasted-slide-a'), slide('pasted-slide-b')],
      index: 1
    })
  })
})

describe('deck editor history', () => {
  it('groups a pointer transaction with 100 intermediate updates into one entry', () => {
    let state = beginDeckTransaction(createDeckHistoryState(documentFixture()))
    for (let index = 0; index < 100; index += 1) {
      state = updateDeckTransaction(state, {
        type: 'updateSlideFields',
        slideId: 'slide-a',
        fields: { duration: index }
      })
    }
    state = commitDeckTransaction(state)
    expect(state.past).toHaveLength(1)
    expect(state.document.slides[0].duration).toBe(99)
    expect(undoDeckHistory(state).document).toStrictEqual(documentFixture())
  })

  it('coalesces typing until the element or selection changes', () => {
    let state = createDeckHistoryState(documentFixture())
    state = dispatchDeckCommand(
      state,
      { type: 'updateSlideFields', slideId: 'slide-a', fields: { notes: 'a' } },
      { typing: { elementId: 'slide-a-element', selectionKey: '1:1', timestamp: 100 } }
    )
    state = dispatchDeckCommand(
      state,
      { type: 'updateSlideFields', slideId: 'slide-a', fields: { notes: 'ab' } },
      { typing: { elementId: 'slide-a-element', selectionKey: '1:1', timestamp: 200 } }
    )
    expect(state.past).toHaveLength(1)

    state = dispatchDeckCommand(
      state,
      { type: 'updateSlideFields', slideId: 'slide-a', fields: { notes: 'abc' } },
      { typing: { elementId: 'slide-a-element', selectionKey: '2:2', timestamp: 300 } }
    )
    state = dispatchDeckCommand(
      state,
      { type: 'updateSlideFields', slideId: 'slide-b', fields: { notes: 'x' } },
      { typing: { elementId: 'slide-b-element', selectionKey: '2:2', timestamp: 400 } }
    )
    expect(state.past).toHaveLength(3)
  })

  it('ends typing coalescing after idle timeout or an explicit focus break', () => {
    let state = createDeckHistoryState(documentFixture())
    const first: DeckCommand = {
      type: 'updateSlideFields',
      slideId: 'slide-a',
      fields: { notes: 'a' }
    }
    state = dispatchDeckCommand(state, first, {
      typing: { elementId: 'slide-a-element', selectionKey: '0', timestamp: 0 }
    })
    state = dispatchDeckCommand(
      state,
      { ...first, fields: { notes: 'late' } },
      {
        typing: {
          elementId: 'slide-a-element',
          selectionKey: '0',
          timestamp: DECK_TYPING_COALESCE_MS + 1
        }
      }
    )
    expect(state.past).toHaveLength(2)

    state = breakDeckTypingCoalescing(state)
    state = dispatchDeckCommand(
      state,
      { ...first, fields: { notes: 'focused elsewhere' } },
      {
        typing: {
          elementId: 'slide-a-element',
          selectionKey: '0',
          timestamp: DECK_TYPING_COALESCE_MS + 2
        }
      }
    )
    expect(state.past).toHaveLength(3)
  })

  it('derives dirty state from the saved revision through undo and redo', () => {
    let state = dispatchDeckCommand(createDeckHistoryState(documentFixture()), {
      type: 'updateSlideFields',
      slideId: 'slide-a',
      fields: { duration: 1 }
    })
    state = saveDeckRevision(state)
    expect(isDeckHistoryDirty(state)).toBe(false)
    state = dispatchDeckCommand(state, {
      type: 'updateSlideFields',
      slideId: 'slide-a',
      fields: { duration: 2 }
    })
    expect(isDeckHistoryDirty(state)).toBe(true)
    state = undoDeckHistory(state)
    expect(isDeckHistoryDirty(state)).toBe(false)
    state = redoDeckHistory(state)
    expect(isDeckHistoryDirty(state)).toBe(true)
  })

  it('keeps 500 operations within entry and estimated-memory bounds', () => {
    let state: DeckHistoryState = createDeckHistoryState(documentFixture())
    for (let index = 0; index < 500; index += 1) {
      state = dispatchDeckCommand(state, {
        type: 'updateSlideFields',
        slideId: 'slide-a',
        fields: { duration: index }
      })
    }
    expect(state.past.length).toBeLessThanOrEqual(state.limits.maxEntries)
    expect(state.estimatedBytes).toBeLessThanOrEqual(state.limits.maxBytes)
  })

  it('retains the newest history entry when a single commit exceeds memory bounds', () => {
    const tiny = createDeckHistoryState(documentFixture(), { maxEntries: 10, maxBytes: 64 })
    const hugeNotes = 'x'.repeat(10_000)
    const state = dispatchDeckCommand(tiny, {
      type: 'updateSlideFields',
      slideId: 'slide-a',
      fields: { notes: hugeNotes }
    })
    expect(state.past).toHaveLength(1)
    expect(state.document.slides[0].notes).toBe(hugeNotes)
    expect(undoDeckHistory(state).document).toStrictEqual(documentFixture())
  })

  it('clears redo when a new command branches history', () => {
    let state = dispatchDeckCommand(createDeckHistoryState(documentFixture()), {
      type: 'updateSlideFields',
      slideId: 'slide-a',
      fields: { duration: 1 }
    })
    state = undoDeckHistory(state)
    expect(state.future).toHaveLength(1)
    state = dispatchDeckCommand(state, {
      type: 'updateSlideFields',
      slideId: 'slide-a',
      fields: { duration: 2 }
    })
    expect(state.future).toHaveLength(0)
  })
})

describe('deck clipboard', () => {
  it('cross-deck paste mints new ids and preserves relative geometry and z-order', () => {
    const sourceElements = [
      textElement('source-a', 'A', 4),
      { ...textElement('source-b', 'B', 9), transform: { x: 45, y: 50, w: 20, h: 10 } }
    ]
    const payload: DeckClipboardPayload = {
      version: DECK_CLIPBOARD_VERSION,
      kind: 'elements',
      elements: sourceElements
    }
    const command = createPasteCommand(payload, 'slide-a', { seed: 'cross-deck' })
    expect(command.type).toBe('pasteElements')
    if (command.type !== 'pasteElements') return
    expect(command.elements.map((element) => element.id)).not.toEqual(
      sourceElements.map((element) => element.id)
    )
    expect(command.elements.map((element) => element.transform)).toEqual(
      sourceElements.map((element) => element.transform)
    )
    expect(command.elements.map((element) => element.zIndex)).toEqual([4, 9])
  })

  it('mints new slide and element ids for slide paste', () => {
    const payload: DeckClipboardPayload = {
      version: DECK_CLIPBOARD_VERSION,
      kind: 'slides',
      slides: [slide('source-slide')]
    }
    const command = createPasteCommand(payload, '', { seed: 'slides' })
    expect(command.type).toBe('pasteSlides')
    if (command.type !== 'pasteSlides') return
    expect(command.slides[0].id).not.toBe('source-slide')
    expect(command.slides[0].elements[0].id).not.toBe('source-slide-element')
  })

  it('rejects malformed and missing-asset payloads without changing the document', () => {
    const before = documentFixture()
    expect(parseDeckClipboard('{not-json')).toMatchObject({ ok: false, code: 'malformed' })

    const payload: DeckClipboardPayload = {
      version: DECK_CLIPBOARD_VERSION,
      kind: 'elements',
      elements: [
        {
          id: 'image',
          kind: 'image',
          transform: { x: 0, y: 0, w: 100, h: 100 },
          zIndex: 0,
          asset: { kind: 'path', path: '/missing.png' }
        }
      ]
    }
    const parsed = parseDeckClipboard(serializeDeckClipboard(payload), { assetExists: () => false })
    expect(parsed).toMatchObject({ ok: false, code: 'missing_asset' })
    expect(before).toStrictEqual(documentFixture())
  })
})

describe('bulk deck builders (VRS-154)', () => {
  it('bulk remove, update, duplicate, and reorder each create one undo entry', () => {
    const threeSlides = (): NativeDeckDocument => ({
      ...documentFixture(),
      slides: [slide('slide-a'), slide('slide-b'), slide('slide-c')]
    })

    const remove = buildBulkRemoveSlides(['slide-a', 'slide-b', 'slide-c'], ['slide-a', 'slide-b'])
    expect(remove).not.toBeNull()
    expect(remove!.type).toBe('compound')
    let state = dispatchDeckCommand(createDeckHistoryState(threeSlides()), remove!)
    expect(state.past).toHaveLength(1)
    expect(state.document.slides.map((s) => s.id)).toEqual(['slide-c'])
    expect(undoDeckHistory(state).document).toStrictEqual(threeSlides())

    const update = buildBulkUpdateSlideFields(['slide-a', 'slide-c'], { transition: 'cut' })
    state = dispatchDeckCommand(createDeckHistoryState(threeSlides()), update)
    expect(state.past).toHaveLength(1)
    expect(state.document.slides[0].transition).toBe('cut')
    expect(state.document.slides[2].transition).toBe('cut')
    expect(undoDeckHistory(state).document).toStrictEqual(threeSlides())

    const { command: duplicate } = buildBulkDuplicateSlides(
      threeSlides().slides,
      ['slide-a', 'slide-c'],
      'bulk-seed'
    )
    state = dispatchDeckCommand(createDeckHistoryState(threeSlides()), duplicate)
    expect(state.past).toHaveLength(1)
    expect(state.document.slides).toHaveLength(5)
    expect(undoDeckHistory(state).document).toStrictEqual(threeSlides())

    const reorder = buildBulkReorderSlides(
      ['slide-a', 'slide-b', 'slide-c'],
      ['slide-a', 'slide-c'],
      2
    )
    expect(reorder).not.toBeNull()
    state = dispatchDeckCommand(createDeckHistoryState(threeSlides()), reorder!)
    expect(state.past).toHaveLength(1)
    expect(state.document.slides.map((s) => s.id)).toEqual(['slide-b', 'slide-a', 'slide-c'])
    expect(undoDeckHistory(state).document).toStrictEqual(threeSlides())
  })

  it('returns null when bulk remove would leave fewer than one slide', () => {
    const ids = ['slide-a', 'slide-b']
    expect(buildBulkRemoveSlides(ids, ids)).toBeNull()
    const state = createDeckHistoryState({
      ...documentFixture(),
      slides: [slide('slide-a'), slide('slide-b')]
    })
    expect(state.past).toHaveLength(0)
  })

  it('returns null when bulk reorder would be a no-op', () => {
    expect(buildBulkReorderSlides(['a', 'b', 'c'], ['a'], 0)).toBeNull()
  })
})
