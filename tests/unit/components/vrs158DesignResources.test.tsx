import { fireEvent, render, screen } from '@testing-library/react'
import { DesignResourcesPanel } from '../../../src/renderer/src/components/workspace/DesignResourcesPanel'
import { LayoutApplyDialog } from '../../../src/renderer/src/components/workspace/LayoutApplyDialog'
import { TextBoxInspector } from '../../../src/renderer/src/components/workspace/TextBoxInspector'
import type {
  NamedStyle,
  NativeDeckDocument,
  NativeSlide,
  NativeSlideLayout
} from '../../../src/shared/slideDocuments'

const titleBodyLayout: NativeSlideLayout = {
  id: 'layout-title-body',
  name: 'Title + Body',
  revision: 1,
  isBuiltIn: true,
  background: { kind: 'color', color: '#000000' },
  elements: [
    {
      kind: 'richText',
      id: 'layout-title',
      transform: { x: 8, y: 12, w: 84, h: 18 },
      zIndex: 1,
      content: {
        blocks: [{ type: 'paragraph', align: 'center', spans: [{ text: 'Title' }] }]
      }
    },
    {
      kind: 'richText',
      id: 'layout-body',
      transform: { x: 8, y: 36, w: 84, h: 48 },
      zIndex: 2,
      content: {
        blocks: [{ type: 'paragraph', align: 'center', spans: [{ text: 'Body' }] }]
      }
    }
  ],
  placeholders: [
    { id: 'ph-title', role: 'title', elementId: 'layout-title', label: 'Title', required: true },
    { id: 'ph-body', role: 'body', elementId: 'layout-body', label: 'Body' }
  ]
}

const sampleSlide: NativeSlide = {
  id: 'slide-1',
  background: { kind: 'color', color: '#000000' },
  elements: [
    {
      kind: 'richText',
      id: 'el-1',
      transform: { x: 8, y: 18, w: 84, h: 56 },
      zIndex: 0,
      textStyle: { color: '#ffffff', fontSize: 36 },
      content: {
        blocks: [{ type: 'paragraph', align: 'center', spans: [{ text: 'Hello' }] }]
      }
    }
  ]
}

const builtinText: NamedStyle = {
  id: 'builtin-text-body',
  name: 'Body',
  revision: 1,
  isBuiltIn: true,
  kind: 'text',
  textStyle: { color: '#ffffff', fontSize: 32 }
}

function baseDoc(extraStyles: NamedStyle[] = []): NativeDeckDocument {
  return {
    schemaVersion: 2,
    referenceWidth: 1920,
    referenceHeight: 1080,
    namedStyles: [builtinText, ...extraStyles],
    themes: [
      {
        id: 'theme-core',
        name: 'Core',
        revision: 1,
        isBuiltIn: true,
        styleIds: [builtinText.id]
      }
    ],
    layouts: [titleBodyLayout],
    slides: [sampleSlide]
  }
}

describe('VRS-158 design resource operator UI', () => {
  it('DesignResourcesPanel creates styles, delete-replaces, and imports JSON', () => {
    const onDispatch = jest.fn()
    const onApplyLayout = jest.fn()
    const custom: NamedStyle = {
      id: 'custom-to-delete',
      name: 'Deletable',
      revision: 1,
      kind: 'text',
      textStyle: { color: '#112233', fontSize: 24 }
    }
    const withCustom = baseDoc([custom])

    render(
      <DesignResourcesPanel
        document={withCustom}
        onDispatch={onDispatch}
        onApplyLayout={onApplyLayout}
      />
    )

    const panel = screen.getByTestId('design-resources-panel')
    expect(panel).toHaveAttribute('data-capability-gate', 'none')

    fireEvent.click(screen.getByTestId('create-named-style'))
    expect(onDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'upsertNamedStyle',
        style: expect.objectContaining({ kind: 'text' })
      })
    )

    fireEvent.click(screen.getByTestId('delete-style-custom-to-delete'))
    expect(onDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'deleteNamedStyle',
        styleId: 'custom-to-delete',
        replacementStyleId: 'builtin-text-body'
      })
    )

    fireEvent.click(screen.getByTestId('apply-layout-layout-title-body'))
    expect(onApplyLayout).toHaveBeenCalledWith('layout-title-body')

    const exportBundle = {
      themes: withCustom.themes,
      namedStyles: withCustom.namedStyles,
      layouts: withCustom.layouts
    }
    fireEvent.change(screen.getByTestId('design-resources-json'), {
      target: { value: JSON.stringify(exportBundle) }
    })
    fireEvent.click(screen.getByTestId('import-design-resources'))
    expect(onDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'replaceDesignResources',
        namedStyles: expect.any(Array),
        themes: expect.any(Array),
        layouts: expect.any(Array)
      })
    )
  })

  it('LayoutApplyDialog confirm dispatches apply with mode and confirm flag', () => {
    const onApply = jest.fn()
    const onClose = jest.fn()
    const doc = baseDoc()

    render(
      <LayoutApplyDialog
        isOpen
        onClose={onClose}
        slide={doc.slides[0]!}
        layout={doc.layouts![0]!}
        onApply={onApply}
      />
    )

    const dialog = screen.getByTestId('layout-apply-dialog')
    expect(dialog).toHaveAttribute('data-capability-gate', 'none')
    fireEvent.click(screen.getByTestId('layout-apply-confirm'))
    expect(onApply).toHaveBeenCalledWith('mapPlaceholders', false)
    expect(onClose).toHaveBeenCalled()
  })

  it('named-style attach UI is Core Free and routes attach/detach', () => {
    const onAttachStyle = jest.fn()
    const onDetachStyles = jest.fn()
    const onClearOverrides = jest.fn()
    const onChange = jest.fn()

    render(
      <TextBoxInspector
        boxStyle={{ padding: 4 }}
        textStyle={{ lineHeight: 1.2 }}
        textStyleId={null}
        boxStyleId={null}
        colorStyleId={null}
        namedStyleOptions={[
          { id: 't1', name: 'Title', kind: 'text' },
          { id: 'b1', name: 'Box', kind: 'box' },
          { id: 'c1', name: 'White', kind: 'color' }
        ]}
        onAttachStyle={onAttachStyle}
        onDetachStyles={onDetachStyles}
        onClearOverrides={onClearOverrides}
        onChange={onChange}
      />
    )

    const attach = screen.getByTestId('named-style-attach')
    expect(attach).toHaveAttribute('data-capability-gate', 'none')
    expect(screen.getByTestId('text-box-inspector')).toHaveAttribute('data-capability-gate', 'none')

    const selects = attach.querySelectorAll('select')
    expect(selects.length).toBe(3)
    fireEvent.change(selects[0]!, { target: { value: 't1' } })
    expect(onAttachStyle).toHaveBeenCalledWith({ textStyleId: 't1' })

    fireEvent.click(screen.getByTestId('detach-named-styles'))
    expect(onDetachStyles).toHaveBeenCalled()
  })
})
