import {
  applyCommand,
  assertLayoutPlanApplicable,
  bakeDocumentStyles,
  createBuiltInNamedStyles,
  createStarterNativeDeckDocument,
  detachElementStyles,
  exportDesignResources,
  importDesignResources,
  invertCommand,
  planLayoutApplication,
  resolveElementStyles,
  resolveNamedStyle,
  StyleResolveError,
  withBuiltInDesignResources,
  type NamedStyle,
  type NativeDeckDocument,
  type NativeRichTextElement
} from '../../../src/shared/slideDocuments'

function baseDoc(): NativeDeckDocument {
  return withBuiltInDesignResources(
    createStarterNativeDeckDocument({ title: 'VRS-158', seed: 'vrs158' })
  )
}

describe('VRS-158 deck themes, named styles, and layouts', () => {
  it('propagates named style updates to attached elements but not detached ones', () => {
    let doc = baseDoc()
    const style: NamedStyle = {
      id: 'custom-title',
      name: 'Custom Title',
      revision: 1,
      kind: 'text',
      textStyle: { color: '#ff0000', fontSize: 40 }
    }
    doc = applyCommand(doc, { type: 'upsertNamedStyle', style })
    const slideId = doc.slides[0]!.id
    const elementId = doc.slides[0]!.elements[0]!.id
    doc = applyCommand(doc, {
      type: 'attachElementStyle',
      slideId,
      elementId,
      textStyleId: 'custom-title'
    })

    expect(resolveElementStyles(doc, doc.slides[0]!.elements[0]!).textStyle?.color).toBe('#ff0000')

    const detached = detachElementStyles(doc, doc.slides[0]!.elements[0]!) as NativeRichTextElement
    expect(detached.textStyleId).toBeUndefined()
    expect(detached.textStyle?.color).toBe('#ff0000')

    doc = applyCommand(doc, {
      type: 'upsertNamedStyle',
      style: {
        ...style,
        revision: 2,
        textStyle: { color: '#00ff00', fontSize: 40 }
      }
    })
    expect(resolveElementStyles(doc, doc.slides[0]!.elements[0]!).textStyle?.color).toBe('#00ff00')
    expect(resolveElementStyles(doc, detached).textStyle?.color).toBe('#ff0000')
  })

  it('keeps property overrides across base style updates and clears them back to inherited', () => {
    let doc = baseDoc()
    const style: NamedStyle = {
      id: 'body',
      name: 'Body',
      revision: 1,
      kind: 'text',
      textStyle: { color: '#ffffff', fontSize: 32 }
    }
    doc = applyCommand(doc, { type: 'upsertNamedStyle', style })
    const slideId = doc.slides[0]!.id
    const elementId = doc.slides[0]!.elements[0]!.id
    doc = applyCommand(doc, {
      type: 'attachElementStyle',
      slideId,
      elementId,
      textStyleId: 'body'
    })
    doc = applyCommand(doc, {
      type: 'setElementStyleOverrides',
      slideId,
      elementId,
      textStyleOverrides: { fontSize: 48 }
    })

    let resolved = resolveElementStyles(doc, doc.slides[0]!.elements[0]!)
    expect(resolved.textStyle?.fontSize).toBe(48)
    expect(resolved.textStyle?.color).toBe('#ffffff')

    doc = applyCommand(doc, {
      type: 'upsertNamedStyle',
      style: {
        ...style,
        revision: 2,
        textStyle: { color: '#abcdef', fontSize: 32 }
      }
    })
    resolved = resolveElementStyles(doc, doc.slides[0]!.elements[0]!)
    expect(resolved.textStyle?.color).toBe('#abcdef')
    expect(resolved.textStyle?.fontSize).toBe(48)

    doc = applyCommand(doc, {
      type: 'setElementStyleOverrides',
      slideId,
      elementId,
      textStyleOverrides: null
    })
    resolved = resolveElementStyles(doc, doc.slides[0]!.elements[0]!)
    expect(resolved.textStyle?.fontSize).toBe(32)
    expect(resolved.textStyle?.color).toBe('#abcdef')
  })

  it('rejects cyclic named style references with an actionable error', () => {
    const doc = baseDoc()
    const cyclic: NativeDeckDocument = {
      ...doc,
      namedStyles: [
        ...(doc.namedStyles ?? []),
        {
          id: 'a',
          name: 'A',
          revision: 1,
          kind: 'text',
          basedOnId: 'b',
          textStyle: { color: '#111111' }
        },
        {
          id: 'b',
          name: 'B',
          revision: 1,
          kind: 'text',
          basedOnId: 'a',
          textStyle: { color: '#222222' }
        }
      ]
    }
    expect(() => resolveNamedStyle(cyclic, 'a', 'text')).toThrow(StyleResolveError)
    try {
      resolveNamedStyle(cyclic, 'a', 'text')
    } catch (error) {
      const styled = error as StyleResolveError
      expect(styled.code).toBe('cycle')
      expect(styled.message).toMatch(/cyclic/i)
      expect(styled.cyclePath?.join('→')).toMatch(/a/)
    }
  })

  it('plans layout application and refuses silent destructive apply without confirm', () => {
    const doc = baseDoc()
    const layout = doc.layouts![0]!
    const slide = doc.slides[0]!
    const plan = planLayoutApplication(slide, layout, { mode: 'replace' })
    expect(plan.requiresDestructiveConfirm).toBe(true)
    expect(plan.removedElementIds.length).toBeGreaterThan(0)
    expect(() => assertLayoutPlanApplicable(plan, false)).toThrow(/confirmDestructive/i)
    expect(() => assertLayoutPlanApplicable(plan, true)).not.toThrow()

    const mapped = planLayoutApplication(slide, layout, { mode: 'mapPlaceholders' })
    expect(mapped.previewSlide.elements.length).toBeGreaterThan(0)
  })

  it('mapPlaceholders retain path applies without confirm and keeps unmatched authored content', () => {
    let doc = baseDoc()
    const layout = doc.layouts![0]!
    // Shape elements are not compatible with title/body placeholders, so they stay unmatched.
    const extra = {
      kind: 'shape' as const,
      id: 'extra-unmatched',
      transform: { x: 0, y: 0, w: 20, h: 10 },
      zIndex: 9,
      shapeType: 'rect' as const,
      boxStyle: { backgroundColor: '#ff00ff' }
    }
    doc = {
      ...doc,
      slides: doc.slides.map((candidate, index) =>
        index === 0 ? { ...candidate, elements: [...candidate.elements, extra] } : candidate
      )
    }
    const source = doc.slides[0]!
    const retainPlan = planLayoutApplication(source, layout, {
      mode: 'mapPlaceholders',
      confirmDestructive: false
    })
    expect(retainPlan.requiresDestructiveConfirm).toBe(true)
    expect(retainPlan.removedElementIds).toEqual([])
    expect(retainPlan.unmatchedAuthoredElementIds).toContain('extra-unmatched')
    expect(() => assertLayoutPlanApplicable(retainPlan, false)).not.toThrow()
    const retainedInPreview = retainPlan.previewSlide.elements.filter(
      (element) =>
        element.kind === 'shape' &&
        element.shapeType === 'rect' &&
        element.boxStyle?.backgroundColor === '#ff00ff'
    )
    expect(retainedInPreview.length).toBe(1)

    doc = applyCommand(doc, {
      type: 'applyLayout',
      slideId: source.id,
      layoutId: layout.id,
      mode: 'mapPlaceholders',
      confirmDestructive: false
    })
    const applied = doc.slides[0]!
    expect(
      applied.elements.some(
        (element) =>
          element.kind === 'shape' &&
          element.shapeType === 'rect' &&
          element.boxStyle?.backgroundColor === '#ff00ff'
      )
    ).toBe(true)
  })

  it('export/import remaps colliding ids and reports missing fonts/assets', () => {
    const doc = baseDoc()
    const bundle = exportDesignResources(doc)
    expect(bundle.namedStyles!.length).toBeGreaterThan(0)
    const result = importDesignResources(doc, bundle, {
      seed: 'import-test',
      fontExists: () => false,
      assetExists: () => false
    })
    expect(result.report.remappedStyleIds.length).toBeGreaterThan(0)
    expect(Array.isArray(result.report.missingFonts)).toBe(true)
    expect(result.document.namedStyles!.length).toBeGreaterThan(doc.namedStyles!.length)
  })

  it('requires replace or detach when deleting an in-use style', () => {
    let doc = baseDoc()
    const styleId = createBuiltInNamedStyles().find((style) => style.kind === 'text')!.id
    const slideId = doc.slides[0]!.id
    const elementId = doc.slides[0]!.elements[0]!.id
    doc = applyCommand(doc, {
      type: 'attachElementStyle',
      slideId,
      elementId,
      textStyleId: styleId
    })
    expect(() => applyCommand(doc, { type: 'deleteNamedStyle', styleId })).toThrow(
      /replacementStyleId|detach/i
    )

    const detached = applyCommand(doc, {
      type: 'deleteNamedStyle',
      styleId,
      detach: true
    })
    const element = detached.slides[0]!.elements[0] as NativeRichTextElement
    expect(element.textStyleId).toBeUndefined()
    expect(detached.namedStyles!.some((style) => style.id === styleId)).toBe(false)
  })

  it('bakes resolved styles at project time', () => {
    let doc = baseDoc()
    const style: NamedStyle = {
      id: 'bake-me',
      name: 'Bake',
      revision: 1,
      kind: 'text',
      textStyle: { color: '#123456', fontSize: 22 }
    }
    doc = applyCommand(doc, { type: 'upsertNamedStyle', style })
    doc = applyCommand(doc, {
      type: 'attachElementStyle',
      slideId: doc.slides[0]!.id,
      elementId: doc.slides[0]!.elements[0]!.id,
      textStyleId: 'bake-me'
    })
    const baked = bakeDocumentStyles(doc)
    const element = baked.slides[0]!.elements[0] as NativeRichTextElement
    expect(element.textStyleId).toBeUndefined()
    expect(element.textStyle?.color).toBe('#123456')
  })

  it('inverts design resource commands for undo', () => {
    const before = baseDoc()
    const style: NamedStyle = {
      id: 'undo-style',
      name: 'Undo',
      revision: 1,
      kind: 'color',
      color: '#010203'
    }
    const command = { type: 'upsertNamedStyle' as const, style }
    const after = applyCommand(before, command)
    expect(after.namedStyles!.some((candidate) => candidate.id === 'undo-style')).toBe(true)
    const inverse = invertCommand(command, before)
    const undone = applyCommand(after, inverse)
    expect(undone.namedStyles!.some((candidate) => candidate.id === 'undo-style')).toBe(false)
  })

  it('ships Core Free built-ins without paid capability gates in the API', () => {
    const styles = createBuiltInNamedStyles()
    expect(styles.every((style) => style.isBuiltIn)).toBe(true)
    expect(styles.some((style) => style.kind === 'color' && style.color === '#000000')).toBe(true)
    expect(styles.some((style) => style.kind === 'color' && style.color === '#ffffff')).toBe(true)
  })

  it('undoes applyLayout duplicateSlide by removing the inserted slide', () => {
    const before = baseDoc()
    const layout = before.layouts![0]!
    const slideId = before.slides[0]!.id
    const command = {
      type: 'applyLayout' as const,
      slideId,
      layoutId: layout.id,
      mode: 'duplicateSlide' as const,
      seed: 'undo-dup'
    }
    const after = applyCommand(before, command)
    expect(after.slides.length).toBe(before.slides.length + 1)
    const inverse = invertCommand(command, before)
    const undone = applyCommand(after, inverse)
    expect(undone.slides.map((slide) => slide.id)).toEqual(before.slides.map((slide) => slide.id))
  })

  it('undoes deleteTheme / deleteLayout slide-level mutations', () => {
    let before = baseDoc()
    const themeId = before.themes![0]!.id
    const layoutId = before.layouts![0]!.id
    before = {
      ...before,
      slides: before.slides.map((slide, index) =>
        index === 0 ? { ...slide, themeId, layoutId } : slide
      )
    }
    const deleteTheme = { type: 'deleteTheme' as const, themeId }
    const afterTheme = applyCommand(before, deleteTheme)
    expect(afterTheme.slides[0]!.themeId).toBeUndefined()
    const undoneTheme = applyCommand(afterTheme, invertCommand(deleteTheme, before))
    expect(undoneTheme.slides[0]!.themeId).toBe(themeId)
    expect(undoneTheme.themes!.some((theme) => theme.id === themeId)).toBe(true)

    const deleteLayout = { type: 'deleteLayout' as const, layoutId }
    const afterLayout = applyCommand(before, deleteLayout)
    expect(afterLayout.slides[0]!.layoutId).toBeUndefined()
    const undoneLayout = applyCommand(afterLayout, invertCommand(deleteLayout, before))
    expect(undoneLayout.slides[0]!.layoutId).toBe(layoutId)
    expect(undoneLayout.layouts!.some((layout) => layout.id === layoutId)).toBe(true)
  })

  it('treats basedOnId inheritance as in-use when deleting a named style', () => {
    let doc = baseDoc()
    const parent: NamedStyle = {
      id: 'parent-style',
      name: 'Parent',
      revision: 1,
      kind: 'text',
      textStyle: { color: '#111111', fontSize: 20 }
    }
    const child: NamedStyle = {
      id: 'child-style',
      name: 'Child',
      revision: 1,
      kind: 'text',
      basedOnId: 'parent-style',
      textStyle: { fontSize: 28 }
    }
    doc = applyCommand(doc, { type: 'upsertNamedStyle', style: parent })
    doc = applyCommand(doc, { type: 'upsertNamedStyle', style: child })
    expect(() => applyCommand(doc, { type: 'deleteNamedStyle', styleId: 'parent-style' })).toThrow(
      /replacementStyleId|detach/i
    )
    const detached = applyCommand(doc, {
      type: 'deleteNamedStyle',
      styleId: 'parent-style',
      detach: true
    })
    expect(detached.namedStyles!.some((style) => style.id === 'parent-style')).toBe(false)
    const remaining = detached.namedStyles!.find((style) => style.id === 'child-style')!
    expect(remaining.basedOnId).toBeUndefined()
    expect(remaining.kind === 'text' && remaining.textStyle.color).toBe('#111111')
  })

  it('treats theme styleIds and default colour refs as in-use when deleting', () => {
    let doc = baseDoc()
    const colorStyle: NamedStyle = {
      id: 'theme-color',
      name: 'Theme Color',
      revision: 1,
      kind: 'color',
      color: '#abcdef'
    }
    const otherColor: NamedStyle = {
      id: 'other-color',
      name: 'Other Color',
      revision: 1,
      kind: 'color',
      color: '#010101'
    }
    doc = applyCommand(doc, { type: 'upsertNamedStyle', style: colorStyle })
    doc = applyCommand(doc, { type: 'upsertNamedStyle', style: otherColor })
    doc = applyCommand(doc, {
      type: 'upsertTheme',
      theme: {
        id: 'theme-with-ref',
        name: 'Theme With Ref',
        revision: 1,
        styleIds: ['theme-color', 'other-color'],
        defaultBackgroundColorStyleId: 'theme-color',
        defaultTextColorStyleId: 'theme-color'
      }
    })

    expect(() => applyCommand(doc, { type: 'deleteNamedStyle', styleId: 'theme-color' })).toThrow(
      /replacementStyleId|detach/i
    )

    const replaced = applyCommand(doc, {
      type: 'deleteNamedStyle',
      styleId: 'theme-color',
      replacementStyleId: 'other-color'
    })
    const theme = replaced.themes!.find((candidate) => candidate.id === 'theme-with-ref')!
    expect(theme.styleIds).toEqual(['other-color'])
    expect(theme.defaultBackgroundColorStyleId).toBe('other-color')
    expect(theme.defaultTextColorStyleId).toBe('other-color')
    expect(replaced.namedStyles!.some((style) => style.id === 'theme-color')).toBe(false)

    doc = applyCommand(doc, {
      type: 'upsertTheme',
      theme: {
        id: 'theme-with-ref',
        name: 'Theme With Ref',
        revision: 1,
        styleIds: ['theme-color'],
        defaultBackgroundColorStyleId: 'theme-color',
        defaultTextColorStyleId: 'theme-color'
      }
    })
    const detached = applyCommand(doc, {
      type: 'deleteNamedStyle',
      styleId: 'theme-color',
      detach: true
    })
    const detachedTheme = detached.themes!.find((candidate) => candidate.id === 'theme-with-ref')!
    expect(detachedTheme.styleIds).toEqual([])
    expect(detachedTheme.defaultBackgroundColorStyleId).toBeUndefined()
    expect(detachedTheme.defaultTextColorStyleId).toBeUndefined()
  })

  it('attaching colorStyleId clears local textStyle.color so named colour wins', () => {
    let doc = baseDoc()
    const colorStyle: NamedStyle = {
      id: 'brand-red',
      name: 'Brand Red',
      revision: 1,
      kind: 'color',
      color: '#ff0044'
    }
    doc = applyCommand(doc, { type: 'upsertNamedStyle', style: colorStyle })
    const slideId = doc.slides[0]!.id
    const elementId = doc.slides[0]!.elements[0]!.id
    const before = doc.slides[0]!.elements[0] as NativeRichTextElement
    expect(before.textStyle?.color).toBe('#ffffff')

    doc = applyCommand(doc, {
      type: 'attachElementStyle',
      slideId,
      elementId,
      colorStyleId: 'brand-red'
    })
    const attached = doc.slides[0]!.elements[0] as NativeRichTextElement
    expect(attached.colorStyleId).toBe('brand-red')
    expect(attached.textStyle?.color).toBeUndefined()
    expect(resolveElementStyles(doc, attached).textStyle?.color).toBe('#ff0044')
    expect(resolveElementStyles(doc, attached).color).toBe('#ff0044')
  })

  it('detach delete of one style keeps other named style refs on the element', () => {
    let doc = baseDoc()
    const textStyle: NamedStyle = {
      id: 'text-a',
      name: 'Text A',
      revision: 1,
      kind: 'text',
      textStyle: { fontSize: 42, color: '#111111' }
    }
    const boxStyle: NamedStyle = {
      id: 'box-a',
      name: 'Box A',
      revision: 1,
      kind: 'box',
      boxStyle: { backgroundColor: '#222222' }
    }
    doc = applyCommand(doc, { type: 'upsertNamedStyle', style: textStyle })
    doc = applyCommand(doc, { type: 'upsertNamedStyle', style: boxStyle })
    const slideId = doc.slides[0]!.id
    const elementId = doc.slides[0]!.elements[0]!.id
    doc = applyCommand(doc, {
      type: 'attachElementStyle',
      slideId,
      elementId,
      textStyleId: 'text-a',
      boxStyleId: 'box-a'
    })

    doc = applyCommand(doc, { type: 'deleteNamedStyle', styleId: 'text-a', detach: true })
    const element = doc.slides[0]!.elements[0] as NativeRichTextElement
    expect(element.textStyleId).toBeUndefined()
    expect(element.boxStyleId).toBe('box-a')
    expect(element.textStyle?.fontSize).toBe(42)
    expect(resolveElementStyles(doc, element).boxStyle?.backgroundColor).toBe('#222222')
  })

  it('Local only (null attach) bakes resolved appearance before clearing the ref', () => {
    let doc = baseDoc()
    const textStyle: NamedStyle = {
      id: 'text-b',
      name: 'Text B',
      revision: 1,
      kind: 'text',
      textStyle: { fontSize: 33, fontWeight: 700 }
    }
    doc = applyCommand(doc, { type: 'upsertNamedStyle', style: textStyle })
    const slideId = doc.slides[0]!.id
    const elementId = doc.slides[0]!.elements[0]!.id
    doc = applyCommand(doc, {
      type: 'attachElementStyle',
      slideId,
      elementId,
      textStyleId: 'text-b'
    })
    doc = applyCommand(doc, {
      type: 'attachElementStyle',
      slideId,
      elementId,
      textStyleId: null
    })
    const element = doc.slides[0]!.elements[0] as NativeRichTextElement
    expect(element.textStyleId).toBeUndefined()
    expect(element.textStyle?.fontSize).toBe(33)
    expect(element.textStyle?.fontWeight).toBe(700)
  })
})
