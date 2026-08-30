import { createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import React from 'react'
import {
  BUILTIN_TEMPLATE_IDS,
  cloneBuiltinDisplayTemplate,
  createBlankDisplayTemplate,
  transformToRegionPatch,
  type DisplayTemplate
} from '../../../src/shared/displayTemplates'
import { DisplayRegionCanvas } from '../../../src/renderer/src/components/displayTemplateEditor/DisplayRegionCanvas'
import { DisplayTemplateEditor } from '../../../src/renderer/src/components/displayTemplateEditor/DisplayTemplateEditor'
import { TemplatePreviewFixtures } from '../../../src/renderer/src/components/displayTemplateEditor/TemplatePreviewFixtures'
import { KeyboardScopeProvider } from '../../../src/renderer/src/keyboard/KeyboardScopeProvider'
import { resolveKeyboardScope } from '../../../src/renderer/src/keyboard/scope'
import { regionContentBox } from '../../../src/shared/displayTemplates'

jest.mock('../../../src/renderer/src/stores/settingsStore', () => {
  const templates = [
    cloneBuiltinDisplayTemplate(BUILTIN_TEMPLATE_IDS.scriptureFullscreen)!,
    createBlankDisplayTemplate('mock-custom')
  ]
  templates[1]!.name = 'Custom Mock'
  const assignments = {
    defaults: {
      scripture: BUILTIN_TEMPLATE_IDS.scriptureFullscreen,
      song: BUILTIN_TEMPLATE_IDS.presentationFullscreen,
      presentation: BUILTIN_TEMPLATE_IDS.presentationFullscreen,
      media: BUILTIN_TEMPLATE_IDS.presentationFullscreen,
      other: BUILTIN_TEMPLATE_IDS.presentationFullscreen
    },
    byOutput: {}
  }
  const state = {
    displayTemplates: templates,
    displayTemplateAssignments: assignments,
    updateSettings: jest.fn(
      async (patch: {
        displayTemplates?: DisplayTemplate[]
        displayTemplateAssignments?: typeof assignments
      }) => {
        if (patch.displayTemplates) state.displayTemplates = patch.displayTemplates
        if (patch.displayTemplateAssignments) {
          state.displayTemplateAssignments = patch.displayTemplateAssignments
        }
      }
    )
  }
  const useSettingsStore = Object.assign(
    (selector?: (s: typeof state) => unknown) =>
      typeof selector === 'function' ? selector(state) : state,
    {
      getState: () => state,
      setState: (partial: Partial<typeof state>) => Object.assign(state, partial)
    }
  )
  return { useSettingsStore }
})

function pointerSequence(
  node: Element,
  type: 'pointerdown' | 'pointermove' | 'pointerup',
  clientX: number,
  clientY: number
): void {
  const eventType =
    type === 'pointerdown' ? 'pointerDown' : type === 'pointermove' ? 'pointerMove' : 'pointerUp'
  const event = createEvent[eventType](node, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: 'mouse',
    button: 0,
    buttons: type === 'pointerup' ? 0 : 1
  })
  Object.defineProperties(event, {
    clientX: { get: () => clientX },
    clientY: { get: () => clientY },
    pointerId: { get: () => 1 }
  })
  fireEvent(node, event)
}

describe('DisplayRegionCanvas', () => {
  const originalRO = global.ResizeObserver

  beforeEach(() => {
    global.ResizeObserver = class {
      observe(): void {
        /* no-op */
      }
      unobserve(): void {
        /* no-op */
      }
      disconnect(): void {
        /* no-op */
      }
    } as unknown as typeof ResizeObserver
  })

  afterEach(() => {
    global.ResizeObserver = originalRO
  })

  it('pointer drag and numeric inspector produce identical stored geometry', async () => {
    const template = createBlankDisplayTemplate('canvas-parity')
    const region = template.regions[0]!

    function Harness({
      initial,
      onCommit
    }: {
      initial: DisplayTemplate
      onCommit: (patch: ReturnType<typeof transformToRegionPatch>) => void
    }): React.ReactElement {
      const [doc, setDoc] = React.useState(initial)
      return (
        <DisplayRegionCanvas
          template={doc}
          onCommitTransforms={(transforms) => {
            setDoc((current) => {
              const nextRegions = current.regions.map((candidate) => {
                const transform = transforms.get(candidate.id)
                if (!transform) return candidate
                const patch = transformToRegionPatch(transform)
                onCommit(patch)
                return { ...candidate, ...patch }
              })
              return { ...current, regions: nextRegions }
            })
          }}
        />
      )
    }

    const bindCanvasRect = (): void => {
      const canvas = screen.getByTestId('display-region-canvas')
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
    }

    // Pass 1 — pointer drag/resize commit.
    const pointerCommits: Array<ReturnType<typeof transformToRegionPatch>> = []
    const pass1 = render(
      <Harness
        initial={{ ...template, regions: template.regions.map((r) => ({ ...r })) }}
        onCommit={(p) => pointerCommits.push(p)}
      />
    )
    bindCanvasRect()
    const canvas = screen.getByTestId('display-region-canvas')
    const element = screen.getByTestId(`region-element-${region.id}`)
    pointerSequence(element, 'pointerdown', 100, 100)
    pointerSequence(canvas, 'pointermove', 130, 120)
    pointerSequence(canvas, 'pointerup', 130, 120)
    await waitFor(() => expect(pointerCommits.length).toBeGreaterThan(0))
    const pointerPatch = pointerCommits[pointerCommits.length - 1]!
    pass1.unmount()

    // Pass 2 — drive region-field-* to the same geometry (fresh mount).
    const inspectorCommits: Array<ReturnType<typeof transformToRegionPatch>> = []
    render(
      <Harness
        initial={{ ...template, regions: template.regions.map((r) => ({ ...r })) }}
        onCommit={(p) => inspectorCommits.push(p)}
      />
    )
    bindCanvasRect()
    const selectTarget = screen.getByTestId(`region-element-${region.id}`)
    const canvas2 = screen.getByTestId('display-region-canvas')
    pointerSequence(selectTarget, 'pointerdown', 80, 80)
    pointerSequence(canvas2, 'pointerup', 80, 80)

    await waitFor(() => expect(screen.getByTestId('region-field-x')).toBeTruthy())

    for (const key of ['x', 'y', 'w', 'h'] as const) {
      const field = screen.getByTestId(`region-field-${key}`) as HTMLInputElement
      await userEvent.clear(field)
      await userEvent.type(field, String(pointerPatch[key]))
      fireEvent.blur(field)
    }

    await waitFor(() => expect(inspectorCommits.length).toBeGreaterThan(0))
    const inspectorPatch = inspectorCommits[inspectorCommits.length - 1]!
    expect(inspectorPatch).toEqual(pointerPatch)
    expect(regionContentBox({ ...region, ...pointerPatch })).toEqual(
      regionContentBox({ ...region, ...inspectorPatch })
    )
  })

  it('omits rotate handle and exposes snap toggle', () => {
    const template = createBlankDisplayTemplate('snap-test')
    render(<DisplayRegionCanvas template={template} onCommitTransforms={jest.fn()} />)
    fireEvent.click(screen.getByTestId(`region-element-${template.regions[0]!.id}`))
    expect(screen.queryByTestId('rotate-handle')).toBeNull()
    const snap = screen.getByTestId('toggle-snap')
    expect(snap.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(snap)
    expect(snap.getAttribute('aria-pressed')).toBe('false')
  })

  it('nudge keys move selected region without leaving the canvas scope', () => {
    const template = createBlankDisplayTemplate('nudge-test')
    const onCommit = jest.fn()
    render(<DisplayRegionCanvas template={template} onCommitTransforms={onCommit} />)
    const canvas = screen.getByTestId('display-region-canvas')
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
    const element = screen.getByTestId(`region-element-${template.regions[0]!.id}`)
    // Select without dragging (click-release in place).
    pointerSequence(element, 'pointerdown', 80, 80)
    pointerSequence(canvas, 'pointerup', 80, 80)
    onCommit.mockClear()
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(onCommit).toHaveBeenCalled()
    const map = onCommit.mock.calls[0]![0] as Map<string, { x: number }>
    expect(map.get(template.regions[0]!.id)!.x).toBe(template.regions[0]!.x + 1)
  })
})

describe('DisplayTemplateEditor flows', () => {
  const originalRO = global.ResizeObserver
  const originalConfirm = window.confirm

  beforeEach(() => {
    global.ResizeObserver = class {
      observe(): void {
        /* no-op */
      }
      unobserve(): void {
        /* no-op */
      }
      disconnect(): void {
        /* no-op */
      }
    } as unknown as typeof ResizeObserver
    window.confirm = jest.fn(() => true)
  })

  afterEach(() => {
    global.ResizeObserver = originalRO
    window.confirm = originalConfirm
  })

  function mountEditor(initialTemplateId?: string): void {
    const id = initialTemplateId ?? createBlankDisplayTemplate('open').id
    const { useSettingsStore } = jest.requireMock(
      '../../../src/renderer/src/stores/settingsStore'
    ) as {
      useSettingsStore: { getState: () => { displayTemplates: DisplayTemplate[] } }
    }
    if (!useSettingsStore.getState().displayTemplates.some((template) => template.id === id)) {
      // Ensure the requested id exists when using a fresh blank.
      if (!initialTemplateId) {
        useSettingsStore.getState().displayTemplates.push(createBlankDisplayTemplate('open'))
      }
    }
    render(
      <KeyboardScopeProvider>
        <DisplayTemplateEditor isOpen onClose={jest.fn()} initialTemplateId={id} />
      </KeyboardScopeProvider>
    )
  }

  it('gates built-in edits behind duplicate', async () => {
    mountEditor(BUILTIN_TEMPLATE_IDS.scriptureFullscreen)
    expect(screen.getByTestId('builtin-readonly-banner')).toBeTruthy()
    expect(screen.getByTestId('display-template-editor').getAttribute('data-capability-gate')).toBe(
      'none'
    )
    expect(screen.getByTestId('template-save')).toBeDisabled()
  })

  it('marks dirty and prompts on unsaved close', async () => {
    const onClose = jest.fn()
    const custom = createBlankDisplayTemplate('dirty-close')
    const { useSettingsStore } = jest.requireMock(
      '../../../src/renderer/src/stores/settingsStore'
    ) as {
      useSettingsStore: { getState: () => { displayTemplates: DisplayTemplate[] } }
    }
    useSettingsStore.getState().displayTemplates.push(custom)

    render(
      <KeyboardScopeProvider>
        <DisplayTemplateEditor isOpen onClose={onClose} initialTemplateId={custom.id} />
      </KeyboardScopeProvider>
    )

    const rename = screen.getByTestId('template-rename')
    await userEvent.clear(rename)
    await userEvent.type(rename, 'Dirty Name')
    await waitFor(() => expect(screen.getByTestId('template-dirty')).toBeTruthy())

    // Dialog close is via onClose from Modal — invoke handleClose path by confirming.
    // Trigger by re-selecting another template which also checks dirty.
    fireEvent.click(screen.getByTestId(`template-list-${BUILTIN_TEMPLATE_IDS.scriptureFullscreen}`))
    expect(window.confirm).toHaveBeenCalled()
  })

  it('registers display-template-editor keyboard scope on the whole dialog', () => {
    const custom = createBlankDisplayTemplate('scope-test')
    const { useSettingsStore } = jest.requireMock(
      '../../../src/renderer/src/stores/settingsStore'
    ) as {
      useSettingsStore: { getState: () => { displayTemplates: DisplayTemplate[] } }
    }
    useSettingsStore.getState().displayTemplates.push(custom)

    render(
      <KeyboardScopeProvider>
        <DisplayTemplateEditor isOpen onClose={jest.fn()} initialTemplateId={custom.id} />
      </KeyboardScopeProvider>
    )
    const root = screen.getByTestId('display-template-editor')
    expect(root.getAttribute('data-kbd-scope')).toBe('display-template-editor')
    expect(root.getAttribute('tabIndex')).toBe('0')
    expect(resolveKeyboardScope(root)).toBe('display-template-editor')
    // Modal chrome (close) must resolve to the same scope.
    const close = screen.getByRole('button', { name: 'Close' })
    expect(resolveKeyboardScope(close)).toBe('display-template-editor')
    expect(document.activeElement).toBe(root)
  })

  it('exports the dirty working template when unsaved', async () => {
    const custom = createBlankDisplayTemplate('export-dirty')
    const { useSettingsStore } = jest.requireMock(
      '../../../src/renderer/src/stores/settingsStore'
    ) as {
      useSettingsStore: { getState: () => { displayTemplates: DisplayTemplate[] } }
    }
    useSettingsStore.getState().displayTemplates.push(custom)

    render(
      <KeyboardScopeProvider>
        <DisplayTemplateEditor isOpen onClose={jest.fn()} initialTemplateId={custom.id} />
      </KeyboardScopeProvider>
    )

    const rename = screen.getByTestId('template-rename')
    await userEvent.clear(rename)
    await userEvent.type(rename, 'Exported Dirty Name')
    await waitFor(() => expect(screen.getByTestId('template-dirty')).toBeTruthy())

    fireEvent.click(screen.getByTestId('template-export'))
    const box = screen.getByTestId('template-import-json') as HTMLTextAreaElement
    expect(box.value).toContain('Exported Dirty Name')
  })

  it('shows empty-region and missing-font warnings', async () => {
    const empty = createBlankDisplayTemplate('empty-regions')
    empty.regions = []
    empty.textStyle = undefined as never
    const withFont = createBlankDisplayTemplate('missing-font')
    withFont.regions[0]!.textStyle = { color: '#fff', fontFamily: 'CompletelyMissingFont' }
    const { useSettingsStore } = jest.requireMock(
      '../../../src/renderer/src/stores/settingsStore'
    ) as {
      useSettingsStore: {
        getState: () => { displayTemplates: DisplayTemplate[] }
      }
    }
    useSettingsStore.getState().displayTemplates.push(empty, withFont)

    render(
      <KeyboardScopeProvider>
        <DisplayTemplateEditor isOpen onClose={jest.fn()} initialTemplateId={withFont.id} />
      </KeyboardScopeProvider>
    )
    await waitFor(() => expect(screen.getByTestId('missing-font-warning')).toBeTruthy())

    fireEvent.click(screen.getByTestId(`template-list-${empty.id}`))
    await waitFor(() => expect(screen.getByTestId('empty-regions-warning')).toBeTruthy())
  })

  it('renders assignment inheritance flags', () => {
    const custom = createBlankDisplayTemplate('assign-ui')
    const { useSettingsStore } = jest.requireMock(
      '../../../src/renderer/src/stores/settingsStore'
    ) as {
      useSettingsStore: { getState: () => { displayTemplates: DisplayTemplate[] } }
    }
    useSettingsStore.getState().displayTemplates.push(custom)
    render(
      <KeyboardScopeProvider>
        <DisplayTemplateEditor isOpen onClose={jest.fn()} initialTemplateId={custom.id} />
      </KeyboardScopeProvider>
    )
    expect(screen.getByTestId('assignment-flag-audience-scripture').textContent).toMatch(
      /Inherited/i
    )
  })
})

describe('TemplatePreviewFixtures compositor', () => {
  it('uses SlideStageContent region roles for fixture content', () => {
    const template = cloneBuiltinDisplayTemplate(BUILTIN_TEMPLATE_IDS.scriptureFullscreen)!
    render(<TemplatePreviewFixtures template={template} fixture="scripture" />)
    expect(screen.getByTestId('template-compositor-preview')).toBeTruthy()
    expect(document.querySelector('[data-region-role="body"]')).toBeTruthy()
    const body = template.regions.find((region) => region.role === 'body')!
    const expected = regionContentBox(body)
    const node = document.querySelector('[data-region-role="body"]') as HTMLElement
    expect(node.style.left).toBe(`${expected.left}%`)
  })
})

describe('display-template-editor keyboard scope isolation', () => {
  it('prefers display-template-editor over nested text-entry for undo ownership', () => {
    const root = document.createElement('div')
    root.setAttribute('data-kbd-scope', 'display-template-editor')
    const input = document.createElement('input')
    root.appendChild(input)
    document.body.appendChild(root)
    expect(resolveKeyboardScope(input)).toBe('display-template-editor')
    root.remove()
  })
})
