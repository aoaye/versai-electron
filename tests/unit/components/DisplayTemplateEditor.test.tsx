import { createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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
import { MultiOutputPreview } from '../../../src/renderer/src/components/displayTemplateEditor/MultiOutputPreview'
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

  it('keeps unsaved edits when the operator cancels New or Duplicate', () => {
    const id = createBlankDisplayTemplate('mock-custom').id
    mountEditor(id)
    const rename = screen.getByTestId('template-rename')
    fireEvent.change(rename, { target: { value: 'My unfinished template' } })
    window.confirm = jest.fn(() => false)
    fireEvent.click(screen.getByTestId('template-list-' + id))
    expect(window.confirm).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('template-create'))
    fireEvent.click(screen.getByTestId('template-duplicate'))
    expect(window.confirm).toHaveBeenCalledTimes(2)
    expect(rename).toHaveValue('My unfinished template')
    expect(screen.getByTestId('template-dirty')).toBeTruthy()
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

    await userEvent.click(screen.getByTestId('template-actions-menu'))
    await userEvent.click(screen.getByText('Export JSON…'))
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
    await userEvent.click(screen.getByRole('tab', { name: 'Style & Typography' }))
    await waitFor(() =>
      expect(screen.getAllByTestId('empty-regions-warning').length).toBeGreaterThan(0)
    )
  })

  it('renders assignment inheritance flags', async () => {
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
    await userEvent.click(screen.getByRole('tab', { name: 'Output Assignment' }))
    expect(screen.getByTestId('assignment-flag-audience-scripture').textContent).toMatch(
      /Inherited/i
    )
  })
})

describe('TemplatePreviewFixtures compositor', () => {
  it('uses SlideStageContent region roles for fixture content with proportional containerType', () => {
    const template = cloneBuiltinDisplayTemplate(BUILTIN_TEMPLATE_IDS.scriptureFullscreen)!
    render(<TemplatePreviewFixtures template={template} fixture="scripture" />)
    const preview = screen.getByTestId('template-compositor-preview')
    expect(preview).toBeTruthy()
    expect(preview.style.containerType).toBe('inline-size')
    expect(document.querySelector('[data-region-role="body"]')).toBeTruthy()
    const body = template.regions.find((region) => region.role === 'body')!
    const expected = regionContentBox(body)
    const node = document.querySelector('[data-region-role="body"]') as HTMLElement
    expect(node.style.left).toBe(`${expected.left}%`)
  })
})

describe('VRS-159 aspect switcher + multi-output preview', () => {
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

  it('switches preview aspect families including portrait and custom', async () => {
    const user = userEvent.setup()
    const custom = createBlankDisplayTemplate('aspect-ui')
    custom.name = 'Aspect UI'
    const { useSettingsStore } = jest.requireMock(
      '../../../src/renderer/src/stores/settingsStore'
    ) as {
      useSettingsStore: {
        getState: () => { displayTemplates: DisplayTemplate[] }
        setState: (partial: { displayTemplates: DisplayTemplate[] }) => void
      }
    }
    useSettingsStore.setState({
      displayTemplates: [...useSettingsStore.getState().displayTemplates, custom]
    })

    render(
      <KeyboardScopeProvider>
        <DisplayTemplateEditor isOpen onClose={jest.fn()} initialTemplateId={custom.id} />
      </KeyboardScopeProvider>
    )

    expect(screen.getByTestId('aspect-switcher')).toBeTruthy()
    await user.click(screen.getByTestId('aspect-portrait'))
    expect(screen.getByTestId('aspect-active-label').textContent).toMatch(/portrait/i)
    expect(screen.getByTestId('aspect-edit-mode').textContent).toMatch(/portrait/i)

    await user.click(screen.getByTestId('aspect-custom'))
    expect(screen.getByTestId('aspect-custom-size')).toBeTruthy()
    fireEvent.change(screen.getByTestId('aspect-custom-width'), { target: { value: '3000' } })
    fireEvent.change(screen.getByTestId('aspect-custom-height'), { target: { value: '900' } })
    expect(screen.getByTestId('aspect-active-label').textContent).toMatch(/3000/)
  })

  it('shows override indicators after editing a non-base aspect', async () => {
    const user = userEvent.setup()
    const custom = createBlankDisplayTemplate('override-ui')
    custom.name = 'Override UI'
    const { useSettingsStore } = jest.requireMock(
      '../../../src/renderer/src/stores/settingsStore'
    ) as {
      useSettingsStore: {
        getState: () => { displayTemplates: DisplayTemplate[] }
        setState: (partial: { displayTemplates: DisplayTemplate[] }) => void
      }
    }
    useSettingsStore.setState({
      displayTemplates: [...useSettingsStore.getState().displayTemplates, custom]
    })

    render(
      <KeyboardScopeProvider>
        <DisplayTemplateEditor isOpen onClose={jest.fn()} initialTemplateId={custom.id} />
      </KeyboardScopeProvider>
    )

    await user.click(screen.getByTestId('aspect-4:3'))
    const regionId = custom.regions[0]!.id
    fireEvent.click(screen.getByTestId(`layer-${regionId}`))
    await user.click(screen.getByRole('tab', { name: 'Style & Typography' }))
    // Preferred size change creates sparse override on 4:3 variant
    const preferred = screen.getByTestId('region-preferred-size')
    fireEvent.change(preferred, { target: { value: '55' } })
    await user.click(screen.getByRole('tab', { name: 'Canvas & Layout' }))
    await waitFor(() => {
      expect(screen.getByTestId('region-override-indicators')).toBeTruthy()
      expect(screen.getByTestId('override-badge-preferredSizePt')).toBeTruthy()
    })
  })

  it('renders multi-output preview with pre-service warnings for variant-required', async () => {
    const user = userEvent.setup()
    const custom = createBlankDisplayTemplate('warn-ui')
    custom.name = 'Warn UI'
    custom.aspectPolicy = 'variant-required'
    const { useSettingsStore } = jest.requireMock(
      '../../../src/renderer/src/stores/settingsStore'
    ) as {
      useSettingsStore: {
        getState: () => { displayTemplates: DisplayTemplate[] }
        setState: (partial: { displayTemplates: DisplayTemplate[] }) => void
      }
    }
    useSettingsStore.setState({
      displayTemplates: [...useSettingsStore.getState().displayTemplates, custom]
    })

    render(
      <KeyboardScopeProvider>
        <DisplayTemplateEditor isOpen onClose={jest.fn()} initialTemplateId={custom.id} />
      </KeyboardScopeProvider>
    )

    await user.click(screen.getByRole('tab', { name: 'Output Assignment' }))
    expect(screen.getByTestId('multi-output-preview')).toBeTruthy()
    expect(screen.getByTestId('output-preview-audience')).toBeTruthy()
    expect(screen.getByTestId('output-preview-stage')).toBeTruthy()
    expect(screen.getByTestId('output-preview-stream')).toBeTruthy()
    expect(screen.getByTestId('pagination-authority-select')).toHaveValue('audience')
    expect(screen.getByTestId('pre-service-warnings')).toBeTruthy()
    expect(
      screen.getAllByTestId('pre-service-warning-variant_required_missing').length
    ).toBeGreaterThan(0)
    expect(screen.getByTestId('output-page-count-audience').textContent).toMatch(/1/)
    expect(screen.getByTestId('output-page-count-stage').textContent).toMatch(/1/)
    expect(screen.getByTestId('output-page-count-stream').textContent).toMatch(/1/)
    // Non-authority stage/stream cannot fit at minimum — visible overflow, no extra pages.
    expect(
      screen.getAllByTestId('pre-service-warning-non_authority_overflow').length
    ).toBeGreaterThan(0)
    await user.selectOptions(screen.getByTestId('pagination-authority-select'), 'stage')
  })

  it('surfaces non_authority_overflow when a non-authority output cannot fit at minimum', () => {
    const template = createBlankDisplayTemplate('overflow-ui')
    template.name = 'Overflow UI'
    const assignments = { defaults: {}, paginationAuthority: 'audience' as const }

    render(
      <MultiOutputPreview
        template={template}
        assignments={assignments}
        fixture="scripture"
        authorityPageCount={2}
        fitsAtMinimum={{ stage: false, stream: true }}
        outputs={[
          { outputId: 'audience', width: 1920, height: 1080 },
          { outputId: 'stage', width: 1280, height: 800 },
          { outputId: 'stream', width: 1920, height: 1080 }
        ]}
      />
    )

    const overflow = screen.getByTestId('pre-service-warning-non_authority_overflow')
    expect(overflow).toBeTruthy()
    expect(overflow.textContent).toMatch(/Stage/i)
    expect(overflow.textContent).toMatch(/will not invent extra pages/i)
    expect(screen.getByTestId('output-page-count-audience').textContent).toMatch(/2/)
    expect(screen.getByTestId('output-page-count-stage').textContent).toMatch(/2/)
    expect(screen.getByTestId('output-page-count-stream').textContent).toMatch(/2/)
    expect(screen.queryAllByTestId('pre-service-warning-non_authority_overflow')).toHaveLength(1)
  })

  it('commits safe-area sliders, graphical alignment buttons, and syncs region selection across tabs', async () => {
    const custom = createBlankDisplayTemplate('ui-07-graphical-controls')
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

    // Safe area slider commits changes
    const topSafeSlider = screen.getByTestId('safe-area-top') as HTMLInputElement
    fireEvent.change(topSafeSlider, { target: { value: '12' } })
    expect(topSafeSlider.value).toBe('12')

    // Select a region in Style & Typography tab and verify it syncs back to Canvas & Layout
    await userEvent.click(screen.getByRole('tab', { name: 'Style & Typography' }))
    const regionButtons = screen.getAllByRole('button', { name: custom.regions[0]!.role })
    await userEvent.click(regionButtons[0]!)
    await userEvent.click(screen.getByRole('tab', { name: 'Canvas & Layout' }))

    // Graphical alignment buttons are enabled for the selected region and update aria-pressed
    const hAlignGroup = screen.getByTestId('region-h-align')
    const endAlignBtn = within(hAlignGroup).getByLabelText('Align end')
    await userEvent.click(endAlignBtn)
    expect(endAlignBtn.getAttribute('aria-pressed')).toBe('true')

    const vAlignGroup = screen.getByTestId('region-v-align')
    const bottomAlignBtn = within(vAlignGroup).getByLabelText('Align bottom')
    await userEvent.click(bottomAlignBtn)
    expect(bottomAlignBtn.getAttribute('aria-pressed')).toBe('true')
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
