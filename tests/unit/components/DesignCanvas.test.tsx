import { createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  beginDeckTransaction,
  cancelDeckTransaction,
  commitDeckTransaction,
  createDeckHistoryState,
  undoDeckHistory,
  updateDeckTransaction,
  type NativeDeckDocument,
  type NativeElement,
  type Transform
} from '../../../src/shared/slideDocuments'
import { DesignCanvas } from '../../../src/renderer/src/components/designCanvas/DesignCanvas'
import { transformsEqual } from '../../../src/shared/designCanvas'

function shape(id: string, transform: Transform, zIndex = 0, locked = false): NativeElement {
  return {
    id,
    kind: 'shape',
    shapeType: 'rect',
    transform,
    zIndex,
    ...(locked ? { locked: true } : {})
  }
}

function slideDoc(elements: NativeElement[]): NativeDeckDocument {
  return {
    schemaVersion: 2,
    referenceWidth: 1920,
    referenceHeight: 1080,
    slides: [{ id: 'slide-1', elements }]
  }
}

function pointerSequence(
  node: Element,
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
  clientX: number,
  clientY: number,
  extras: Record<string, unknown> = {}
): void {
  const eventType =
    type === 'pointerdown'
      ? 'pointerDown'
      : type === 'pointermove'
        ? 'pointerMove'
        : type === 'pointerup'
          ? 'pointerUp'
          : 'pointerCancel'
  const event = createEvent[eventType](node, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: 'mouse',
    button: 0,
    buttons: type === 'pointerup' || type === 'pointercancel' ? 0 : 1,
    ...extras
  })
  Object.defineProperties(event, {
    clientX: { get: () => clientX },
    clientY: { get: () => clientY },
    pointerId: { get: () => 1 }
  })
  fireEvent(node, event)
}

describe('DesignCanvas gestures', () => {
  const originalRO = global.ResizeObserver

  beforeEach(() => {
    global.ResizeObserver = class {
      observe(): void {
        /* no-op for jsdom */
      }
      unobserve(): void {
        /* no-op for jsdom */
      }
      disconnect(): void {
        /* no-op for jsdom */
      }
    } as unknown as typeof ResizeObserver
  })

  afterEach(() => {
    global.ResizeObserver = originalRO
  })

  function mount(
    elements: NativeElement[],
    onCommit = jest.fn()
  ): {
    canvas: HTMLElement
    onCommit: jest.Mock
    view: ReturnType<typeof render>
    slide: (typeof slideDoc extends (...args: never) => infer R ? R : never)['slides'][number]
    doc: NativeDeckDocument
  } {
    const doc = slideDoc(elements)
    const slide = doc.slides[0]!
    const view = render(
      <DesignCanvas
        slide={slide}
        referenceWidth={doc.referenceWidth}
        referenceHeight={doc.referenceHeight}
        onCommitTransforms={onCommit}
      />
    )
    const canvas = screen.getByTestId('design-canvas')
    Object.defineProperty(canvas, 'getBoundingClientRect', {
      value: () => ({
        left: 0,
        top: 0,
        right: 640,
        bottom: 360,
        width: 640,
        height: 360,
        x: 0,
        y: 0,
        toJSON: () => ({})
      })
    })
    return { canvas, onCommit, view, slide, doc }
  }

  it('selects on click and supports additive toggle', () => {
    const { canvas } = mount([
      shape('a', { x: 10, y: 10, w: 20, h: 20 }, 1),
      shape('b', { x: 40, y: 40, w: 20, h: 20 }, 2)
    ])
    // Element a centre ≈ (20%, 20%) → (128, 72) in 640×360
    pointerSequence(canvas, 'pointerdown', 128, 72)
    pointerSequence(canvas, 'pointerup', 128, 72)
    expect(screen.getByTestId('canvas-element-a')).toHaveAttribute('aria-selected', 'true')

    // Additive select element b centre ≈ (50%, 50%) → (320, 180)
    pointerSequence(canvas, 'pointerdown', 320, 180, { shiftKey: true })
    pointerSequence(canvas, 'pointerup', 320, 180, { shiftKey: true })
    expect(screen.getByTestId('canvas-element-b')).toHaveAttribute('aria-selected', 'true')
  })

  it('marquee selects intersecting elements', () => {
    const { canvas } = mount([
      shape('a', { x: 10, y: 10, w: 15, h: 15 }, 1),
      shape('b', { x: 50, y: 50, w: 15, h: 15 }, 2)
    ])
    pointerSequence(canvas, 'pointerdown', 5, 5)
    pointerSequence(canvas, 'pointermove', 400, 300)
    expect(screen.getByTestId('canvas-marquee')).toBeInTheDocument()
    pointerSequence(canvas, 'pointerup', 400, 300)
    expect(screen.getByTestId('canvas-element-a')).toHaveAttribute('aria-selected', 'true')
  })

  it('moves with local preview and commits once on pointerup', () => {
    const onCommit = jest.fn()
    const start: Transform = { x: 20, y: 20, w: 20, h: 20 }
    const { canvas } = mount([shape('a', start, 1)], onCommit)

    // Select then drag
    pointerSequence(canvas, 'pointerdown', 200, 120)
    pointerSequence(canvas, 'pointermove', 220, 140)
    pointerSequence(canvas, 'pointerup', 220, 140)

    expect(onCommit).toHaveBeenCalledTimes(1)
    const committed = onCommit.mock.calls[0][0] as Map<string, Transform>
    expect(committed.get('a')).toBeDefined()
    expect(committed.get('a')!.x).not.toBe(start.x)
  })

  it('resize and rotate commit transforms', () => {
    const onCommit = jest.fn()
    const { canvas } = mount([shape('a', { x: 30, y: 30, w: 20, h: 20 }, 1)], onCommit)

    pointerSequence(canvas, 'pointerdown', 256, 144)
    pointerSequence(canvas, 'pointerup', 256, 144)
    expect(screen.getByTestId('resize-handle-se')).toBeInTheDocument()

    const handle = screen.getByTestId('resize-handle-se')
    pointerSequence(handle, 'pointerdown', 300, 180)
    // Bubbles to canvas for move/up in our handler attachment — fire on canvas after capture
    pointerSequence(canvas, 'pointermove', 340, 210)
    pointerSequence(canvas, 'pointerup', 340, 210)
    expect(onCommit).toHaveBeenCalled()

    onCommit.mockClear()
    pointerSequence(canvas, 'pointerdown', 256, 144)
    pointerSequence(canvas, 'pointerup', 256, 144)
    const rotate = screen.getByTestId('rotate-handle')
    // Top handle is ~above centre; a small horizontal move must apply a delta, not jump to ~±90°.
    pointerSequence(rotate, 'pointerdown', 256, 100)
    pointerSequence(canvas, 'pointermove', 270, 100)
    pointerSequence(canvas, 'pointerup', 270, 100)
    expect(onCommit).toHaveBeenCalled()
    const map = onCommit.mock.calls[0][0] as Map<string, Transform>
    const rotation = map.get('a')?.rotation ?? 0
    expect(Math.abs(rotation)).toBeLessThan(45)
    expect(rotation).not.toBe(0)
  })

  it('cancel leaves no commit', () => {
    const onCommit = jest.fn()
    const { canvas } = mount([shape('a', { x: 20, y: 20, w: 20, h: 20 }, 1)], onCommit)
    pointerSequence(canvas, 'pointerdown', 200, 120)
    pointerSequence(canvas, 'pointermove', 260, 160)
    pointerSequence(canvas, 'pointercancel', 260, 160)
    expect(onCommit).not.toHaveBeenCalled()
  })

  it('nudge commits via keyboard arrows', async () => {
    const onCommit = jest.fn()
    const { canvas } = mount([shape('a', { x: 20, y: 20, w: 20, h: 20 }, 1)], onCommit)
    pointerSequence(canvas, 'pointerdown', 200, 120)
    pointerSequence(canvas, 'pointerup', 200, 120)
    await waitFor(() =>
      expect(screen.getByTestId('canvas-element-a')).toHaveAttribute('aria-selected', 'true')
    )
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    await waitFor(() => expect(onCommit).toHaveBeenCalled())
    const map = onCommit.mock.calls[0][0] as Map<string, Transform>
    expect(map.get('a')!.x).toBe(21)
  })

  it('inspector and pointer produce identical document transforms', async () => {
    const user = userEvent.setup()
    const commits: Transform[] = []
    const onCommit = jest.fn((map: Map<string, Transform>) => {
      commits.push(map.get('a')!)
    })
    const { canvas } = mount([shape('a', { x: 10, y: 10, w: 20, h: 20 }, 1)], onCommit)
    pointerSequence(canvas, 'pointerdown', 128, 72)
    pointerSequence(canvas, 'pointerup', 128, 72)

    // Pointer: nudge via keyboard to a known transform, then match inspector.
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    await waitFor(() => expect(commits.length).toBeGreaterThan(0))
    const pointerTransform = commits[commits.length - 1]!

    const xField = screen.getByTestId('transform-field-x')
    await user.clear(xField)
    await user.type(xField, String(pointerTransform.x))
    fireEvent.blur(xField)

    const inspectorTransform = commits[commits.length - 1]!
    expect(transformsEqual(inspectorTransform, pointerTransform)).toBe(true)
  })

  it('zoom controls do not call onCommitTransforms', async () => {
    const user = userEvent.setup()
    const onCommit = jest.fn()
    mount([shape('a', { x: 10, y: 10, w: 20, h: 20 }, 1)], onCommit)
    await user.click(screen.getByLabelText('Zoom in'))
    await user.click(screen.getByLabelText('Zoom out'))
    await user.click(screen.getByLabelText('Fit to canvas'))
    expect(onCommit).not.toHaveBeenCalled()
  })

  it('hides transform handles for locked selection and does not commit locked in moves', async () => {
    const onCommit = jest.fn()
    const doc = slideDoc([
      shape('free', { x: 10, y: 10, w: 20, h: 20 }, 2),
      shape('locked', { x: 40, y: 40, w: 20, h: 20 }, 1, true)
    ])
    const slide = doc.slides[0]!
    const view = render(
      <DesignCanvas
        slide={slide}
        referenceWidth={doc.referenceWidth}
        referenceHeight={doc.referenceHeight}
        onCommitTransforms={onCommit}
        externalSelectionIds={['locked']}
      />
    )
    await waitFor(() => {
      expect(screen.getByTestId('canvas-element-locked')).toHaveAttribute('aria-selected', 'true')
    })
    expect(screen.queryByTestId('resize-handle-se')).not.toBeInTheDocument()
    view.unmount()

    const { canvas } = mount(
      [
        shape('free', { x: 10, y: 10, w: 20, h: 20 }, 2),
        shape('locked', { x: 40, y: 40, w: 20, h: 20 }, 1, true)
      ],
      onCommit
    )
    onCommit.mockClear()
    pointerSequence(canvas, 'pointerdown', 128, 72)
    pointerSequence(canvas, 'pointermove', 160, 100)
    pointerSequence(canvas, 'pointerup', 160, 100)
    expect(onCommit).toHaveBeenCalled()
    const map = onCommit.mock.calls[onCommit.mock.calls.length - 1]![0] as Map<string, Transform>
    expect(map.has('locked')).toBe(false)
    expect(map.has('free')).toBe(true)
  })

  it('group move preview includes sibling members in commit map', () => {
    const onCommit = jest.fn()
    const elements: NativeElement[] = [
      { ...shape('a', { x: 10, y: 10, w: 15, h: 15 }, 1), groupId: 'g1' },
      { ...shape('b', { x: 40, y: 40, w: 15, h: 15 }, 2), groupId: 'g1' }
    ]
    const { canvas } = mount(elements, onCommit)
    // Select a centre (17.5%, 17.5%) ≈ (112, 63)
    pointerSequence(canvas, 'pointerdown', 112, 63)
    pointerSequence(canvas, 'pointermove', 140, 80)
    pointerSequence(canvas, 'pointerup', 140, 80)
    expect(onCommit).toHaveBeenCalled()
    const map = onCommit.mock.calls[0]![0] as Map<string, Transform>
    expect(map.has('a')).toBe(true)
    expect(map.has('b')).toBe(true)
  })
})

describe('gesture history contract', () => {
  it('100 intermediate transform updates commit as one undo entry', () => {
    const start = shape('a', { x: 0, y: 0, w: 10, h: 10 })
    const doc = slideDoc([start])
    let state = beginDeckTransaction(createDeckHistoryState(doc))
    for (let index = 0; index < 100; index += 1) {
      state = updateDeckTransaction(state, {
        type: 'updateElement',
        slideId: 'slide-1',
        elementId: 'a',
        element: shape('a', { x: index, y: 0, w: 10, h: 10 })
      })
    }
    state = commitDeckTransaction(state)
    expect(state.past).toHaveLength(1)
    expect(state.document.slides[0]!.elements[0]!.transform.x).toBe(99)
    const undone = undoDeckHistory(state)
    expect(undone.document.slides[0]!.elements[0]!.transform).toEqual(start.transform)
  })

  it('cancelDeckTransaction restores starting document with no history', () => {
    const start = shape('a', { x: 0, y: 0, w: 10, h: 10 })
    const doc = slideDoc([start])
    let state = beginDeckTransaction(createDeckHistoryState(doc))
    state = updateDeckTransaction(state, {
      type: 'updateElement',
      slideId: 'slide-1',
      elementId: 'a',
      element: shape('a', { x: 50, y: 50, w: 10, h: 10 })
    })
    state = cancelDeckTransaction(state)
    expect(state.past).toHaveLength(0)
    expect(state.document).toEqual(doc)
    expect(state.transaction).toBeUndefined()
  })
})

describe('live isolation while editing unsaved deck', () => {
  it('editing transforms does not mutate a frozen live projection snapshot', () => {
    const shared = slideDoc([shape('el-1', { x: 5, y: 5, w: 30, h: 30 }, 1)])
    // Live output holds an independent clone; editor history owns a separate document tree.
    const liveSnapshot = JSON.parse(JSON.stringify(shared)) as NativeDeckDocument
    const frozen = JSON.parse(JSON.stringify(liveSnapshot)) as NativeDeckDocument

    let editor = createDeckHistoryState(JSON.parse(JSON.stringify(shared)) as NativeDeckDocument)
    editor = beginDeckTransaction(editor)
    for (let i = 0; i < 20; i += 1) {
      editor = updateDeckTransaction(editor, {
        type: 'updateElement',
        slideId: 'slide-1',
        elementId: 'el-1',
        element: shape('el-1', { x: 5 + i, y: 5, w: 30, h: 30 }, 1)
      })
    }
    editor = commitDeckTransaction(editor)

    expect(liveSnapshot).toEqual(frozen)
    expect(editor.document.slides[0]!.elements[0]!.transform.x).toBe(24)
    expect(editor.document).not.toEqual(liveSnapshot)
  })
})

describe('wave 1 regressions (48 & 53)', () => {
  const originalRO = global.ResizeObserver

  beforeEach(() => {
    global.ResizeObserver = class {
      observe(): void {
        /* no-op for jsdom */
      }
      unobserve(): void {
        /* no-op for jsdom */
      }
      disconnect(): void {
        /* no-op for jsdom */
      }
    } as unknown as typeof ResizeObserver
  })

  afterEach(() => {
    global.ResizeObserver = originalRO
  })

  it('does not capture pointer on plain click down, only after move starts', () => {
    const doc = slideDoc([shape('a', { x: 10, y: 10, w: 30, h: 30 }, 1)])
    const onCommit = jest.fn()
    render(
      <DesignCanvas
        slide={doc.slides[0]!}
        referenceWidth={doc.referenceWidth}
        referenceHeight={doc.referenceHeight}
        onCommitTransforms={onCommit}
      />
    )
    const canvas = screen.getByTestId('design-canvas')
    Object.defineProperty(canvas, 'getBoundingClientRect', {
      value: () => ({
        left: 0,
        top: 0,
        right: 640,
        bottom: 360,
        width: 640,
        height: 360,
        x: 0,
        y: 0,
        toJSON: () => ({})
      })
    })
    const setPointerCapture = jest.fn()
    const releasePointerCapture = jest.fn()
    canvas.setPointerCapture = setPointerCapture
    canvas.releasePointerCapture = releasePointerCapture

    // Plain click on element 'a' should NOT capture pointer.
    pointerSequence(canvas, 'pointerdown', 160, 90)
    expect(setPointerCapture).not.toHaveBeenCalled()
    pointerSequence(canvas, 'pointerup', 160, 90)
    expect(releasePointerCapture).not.toHaveBeenCalled()

    // Dragging element 'a' SHOULD capture pointer once move begins and release on up.
    pointerSequence(canvas, 'pointerdown', 160, 90)
    pointerSequence(canvas, 'pointermove', 220, 140)
    expect(setPointerCapture).toHaveBeenCalledTimes(1)
    pointerSequence(canvas, 'pointerup', 220, 140)
    expect(releasePointerCapture).toHaveBeenCalledTimes(1)
  })

  it('makes the canvas focusable and calls onRelinkAsset without capturing Relink clicks', () => {
    const missingImage: NativeElement = {
      id: 'img-1',
      kind: 'image',
      asset: { kind: 'path', path: 'C:/missing.png' },
      transform: { x: 10, y: 10, w: 30, h: 30 },
      zIndex: 1
    }
    const doc = slideDoc([missingImage])
    const onRelinkAsset = jest.fn()
    render(
      <DesignCanvas
        slide={doc.slides[0]!}
        referenceWidth={doc.referenceWidth}
        referenceHeight={doc.referenceHeight}
        onCommitTransforms={jest.fn()}
        assetExists={() => false}
        onRelinkAsset={onRelinkAsset}
      />
    )
    const canvas = screen.getByTestId('design-canvas')
    expect(canvas).toHaveAttribute('tabindex', '0')
    const setPointerCapture = jest.fn()
    canvas.setPointerCapture = setPointerCapture

    const relinkButton = screen.getByTestId('relink-asset')
    fireEvent.pointerDown(relinkButton)
    fireEvent.click(relinkButton)
    expect(setPointerCapture).not.toHaveBeenCalled()
    expect(onRelinkAsset).toHaveBeenCalledWith('img-1')
  })

  it('marks inline rich text editor container as canvas-interactive', () => {
    const textEl: NativeElement = {
      id: 'txt-1',
      kind: 'richText',
      content: {
        blocks: [{ type: 'paragraph', spans: [{ text: 'Hello' }] }]
      },
      transform: { x: 10, y: 10, w: 40, h: 20 },
      zIndex: 1
    }
    const doc = slideDoc([textEl])
    render(
      <DesignCanvas
        slide={doc.slides[0]!}
        document={doc}
        referenceWidth={doc.referenceWidth}
        referenceHeight={doc.referenceHeight}
        onCommitTransforms={jest.fn()}
        inlineId="txt-1"
        inlineEditor={<div data-testid="mock-inline-editor">editing</div>}
      />
    )
    const inlineEditor = screen.getByTestId('mock-inline-editor')
    expect(inlineEditor.closest('[data-canvas-interactive="true"]')).not.toBeNull()
  })
})
