import type {
  DeckTheme,
  LayoutPlaceholder,
  NamedStyle,
  NativeSlideLayout,
  AssetRef,
  BoxStyle,
  FocalPoint,
  ImageCrop,
  NativeDeckDocument,
  NativeElement,
  NativeSlide,
  NativeSlideBackground,
  RichTextBlock,
  SlideGroup,
  TextMark,
  TextStyle,
  Transform
} from './types'

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasOnlyOptionalType(
  value: Record<string, unknown>,
  key: string,
  type: 'string' | 'number' | 'boolean'
): boolean {
  return value[key] === undefined || typeof value[key] === type
}

function isTransform(value: unknown): value is Transform {
  if (!isRecord(value)) return false
  if (
    !['x', 'y', 'w', 'h'].every(
      (key) => typeof value[key] === 'number' && Number.isFinite(value[key])
    )
  ) {
    return false
  }
  return (
    value.rotation === undefined ||
    (typeof value.rotation === 'number' && Number.isFinite(value.rotation))
  )
}

function isAssetRef(value: unknown): value is AssetRef {
  return isRecord(value) && value.kind === 'path' && typeof value.path === 'string'
}

function isTextOutline(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.color === 'string' &&
    typeof value.width === 'number' &&
    Number.isFinite(value.width)
  )
}

function isTextShadow(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.color === 'string' &&
    typeof value.blur === 'number' &&
    Number.isFinite(value.blur) &&
    typeof value.offsetX === 'number' &&
    Number.isFinite(value.offsetX) &&
    typeof value.offsetY === 'number' &&
    Number.isFinite(value.offsetY)
  )
}

function isTextMark(value: unknown): value is TextMark {
  if (!isRecord(value)) return false
  if (
    value.type === 'bold' ||
    value.type === 'italic' ||
    value.type === 'underline' ||
    value.type === 'strikethrough' ||
    value.type === 'superscript' ||
    value.type === 'subscript'
  ) {
    return true
  }
  if (value.type === 'color' || value.type === 'highlight' || value.type === 'fontFamily') {
    return typeof value.value === 'string'
  }
  if (value.type === 'fontSize' || value.type === 'letterSpacing') {
    return typeof value.value === 'number' && Number.isFinite(value.value)
  }
  if (value.type === 'outline') {
    return (
      typeof value.color === 'string' &&
      typeof value.width === 'number' &&
      Number.isFinite(value.width)
    )
  }
  if (value.type === 'shadow') {
    return (
      typeof value.color === 'string' &&
      typeof value.blur === 'number' &&
      Number.isFinite(value.blur) &&
      typeof value.offsetX === 'number' &&
      Number.isFinite(value.offsetX) &&
      typeof value.offsetY === 'number' &&
      Number.isFinite(value.offsetY)
    )
  }
  return false
}

function isBoxPadding(value: unknown): boolean {
  if (typeof value === 'number' && Number.isFinite(value)) return true
  if (!isRecord(value)) return false
  return ['top', 'right', 'bottom', 'left'].every(
    (key) => typeof value[key] === 'number' && Number.isFinite(value[key])
  )
}

function isTextStyle(value: unknown): value is TextStyle {
  if (!isRecord(value)) return false
  return (
    hasOnlyOptionalType(value, 'color', 'string') &&
    hasOnlyOptionalType(value, 'fontSize', 'number') &&
    hasOnlyOptionalType(value, 'fontFamily', 'string') &&
    hasOnlyOptionalType(value, 'bold', 'boolean') &&
    hasOnlyOptionalType(value, 'italic', 'boolean') &&
    hasOnlyOptionalType(value, 'underline', 'boolean') &&
    hasOnlyOptionalType(value, 'strikethrough', 'boolean') &&
    hasOnlyOptionalType(value, 'letterSpacing', 'number') &&
    hasOnlyOptionalType(value, 'lineHeight', 'number') &&
    hasOnlyOptionalType(value, 'paragraphSpacing', 'number') &&
    hasOnlyOptionalType(value, 'highlight', 'string') &&
    (value.outline === undefined || isTextOutline(value.outline)) &&
    (value.shadow === undefined || isTextShadow(value.shadow))
  )
}

function isBoxStyle(value: unknown): value is BoxStyle {
  if (!isRecord(value)) return false
  return (
    hasOnlyOptionalType(value, 'backgroundColor', 'string') &&
    hasOnlyOptionalType(value, 'borderColor', 'string') &&
    hasOnlyOptionalType(value, 'borderWidth', 'number') &&
    hasOnlyOptionalType(value, 'borderRadius', 'number') &&
    hasOnlyOptionalType(value, 'opacity', 'number') &&
    (value.padding === undefined || isBoxPadding(value.padding)) &&
    (value.overflow === undefined || value.overflow === 'fixed' || value.overflow === 'shrink') &&
    hasOnlyOptionalType(value, 'minFontSizePt', 'number') &&
    (value.verticalAlign === undefined ||
      value.verticalAlign === 'top' ||
      value.verticalAlign === 'middle' ||
      value.verticalAlign === 'bottom') &&
    (value.horizontalAlign === undefined ||
      value.horizontalAlign === 'left' ||
      value.horizontalAlign === 'center' ||
      value.horizontalAlign === 'right')
  )
}

function isRichTextBlock(value: unknown): value is RichTextBlock {
  if (
    !isRecord(value) ||
    (value.type !== 'paragraph' && value.type !== 'bullet' && value.type !== 'numbered') ||
    !Array.isArray(value.spans)
  ) {
    return false
  }
  if (
    value.align !== undefined &&
    !['left', 'center', 'right', 'justify'].includes(String(value.align))
  ) {
    return false
  }
  if (
    value.indent !== undefined &&
    (typeof value.indent !== 'number' || !Number.isFinite(value.indent))
  ) {
    return false
  }
  return value.spans.every(
    (span) =>
      isRecord(span) &&
      typeof span.text === 'string' &&
      (span.marks === undefined ||
        (Array.isArray(span.marks) && span.marks.every((mark) => isTextMark(mark))))
  )
}

function isImageCrop(value: unknown): value is ImageCrop {
  if (!isRecord(value)) return false
  return ['x', 'y', 'w', 'h'].every(
    (key) => typeof value[key] === 'number' && Number.isFinite(value[key])
  )
}

function isFocalPoint(value: unknown): value is FocalPoint {
  return (
    isRecord(value) &&
    typeof value.x === 'number' &&
    Number.isFinite(value.x) &&
    typeof value.y === 'number' &&
    Number.isFinite(value.y)
  )
}

function isSlideGroup(value: unknown): value is SlideGroup {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    hasOnlyOptionalType(value, 'name', 'string') &&
    hasOnlyOptionalType(value, 'parentGroupId', 'string')
  )
}

function isNativeElement(value: unknown): value is NativeElement {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    !isTransform(value.transform) ||
    typeof value.zIndex !== 'number' ||
    !hasOnlyOptionalType(value, 'locked', 'boolean') ||
    !hasOnlyOptionalType(value, 'groupId', 'string') ||
    !hasOnlyOptionalType(value, 'name', 'string') ||
    !hasOnlyOptionalType(value, 'hidden', 'boolean')
  ) {
    return false
  }

  switch (value.kind) {
    case 'richText':
      return (
        (value.boxStyle === undefined || isBoxStyle(value.boxStyle)) &&
        (value.textStyle === undefined || isTextStyle(value.textStyle)) &&
        isRecord(value.content) &&
        Array.isArray(value.content.blocks) &&
        value.content.blocks.every((block) => isRichTextBlock(block)) &&
        hasOnlyOptionalType(value, 'textStyleId', 'string') &&
        hasOnlyOptionalType(value, 'boxStyleId', 'string') &&
        hasOnlyOptionalType(value, 'colorStyleId', 'string') &&
        (value.textStyleOverrides === undefined || isTextStyle(value.textStyleOverrides)) &&
        (value.boxStyleOverrides === undefined || isBoxStyle(value.boxStyleOverrides))
      )
    case 'image':
      return (
        isAssetRef(value.asset) &&
        (value.objectFit === undefined ||
          ['contain', 'cover', 'fill'].includes(String(value.objectFit))) &&
        (value.crop === undefined || isImageCrop(value.crop)) &&
        (value.focalPoint === undefined || isFocalPoint(value.focalPoint))
      )
    case 'shape':
      return (
        ['rect', 'ellipse', 'line'].includes(String(value.shapeType)) &&
        (value.boxStyle === undefined || isBoxStyle(value.boxStyle)) &&
        hasOnlyOptionalType(value, 'boxStyleId', 'string') &&
        (value.boxStyleOverrides === undefined || isBoxStyle(value.boxStyleOverrides))
      )
    case 'video':
      return (
        isAssetRef(value.asset) &&
        hasOnlyOptionalType(value, 'muted', 'boolean') &&
        hasOnlyOptionalType(value, 'loop', 'boolean') &&
        (value.poster === undefined || isAssetRef(value.poster))
      )
    default:
      return false
  }
}

function isBackground(value: unknown): value is NativeSlideBackground {
  if (!isRecord(value)) return false
  if (value.kind === 'none') return true
  if (value.kind === 'color') return typeof value.color === 'string'
  if (value.kind === 'image' || value.kind === 'video') return isAssetRef(value.asset)
  return false
}

function isNativeSlide(value: unknown): value is NativeSlide {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    !Array.isArray(value.elements) ||
    !value.elements.every((element) => isNativeElement(element))
  ) {
    return false
  }
  if (
    value.groups !== undefined &&
    (!Array.isArray(value.groups) || !value.groups.every((group) => isSlideGroup(group)))
  ) {
    return false
  }
  return (
    hasOnlyOptionalType(value, 'notes', 'string') &&
    (value.transition === undefined || value.transition === 'cut' || value.transition === 'fade') &&
    hasOnlyOptionalType(value, 'transitionDuration', 'number') &&
    hasOnlyOptionalType(value, 'duration', 'number') &&
    (value.background === undefined || isBackground(value.background)) &&
    hasOnlyOptionalType(value, 'layoutId', 'string') &&
    hasOnlyOptionalType(value, 'themeId', 'string') &&
    hasOnlyOptionalType(value, 'backgroundColorStyleId', 'string')
  )
}

function isNamedStyle(value: unknown): value is NamedStyle {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.name !== 'string' ||
    typeof value.revision !== 'number' ||
    !Number.isFinite(value.revision) ||
    !hasOnlyOptionalType(value, 'isBuiltIn', 'boolean') ||
    !hasOnlyOptionalType(value, 'basedOnId', 'string')
  ) {
    return false
  }
  if (value.kind === 'color') return typeof value.color === 'string'
  if (value.kind === 'text') return isTextStyle(value.textStyle)
  if (value.kind === 'box') return isBoxStyle(value.boxStyle)
  return false
}

function isDeckTheme(value: unknown): value is DeckTheme {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.revision === 'number' &&
    Number.isFinite(value.revision) &&
    Array.isArray(value.styleIds) &&
    value.styleIds.every((id) => typeof id === 'string') &&
    hasOnlyOptionalType(value, 'isBuiltIn', 'boolean') &&
    hasOnlyOptionalType(value, 'defaultBackgroundColorStyleId', 'string') &&
    hasOnlyOptionalType(value, 'defaultTextColorStyleId', 'string')
  )
}

function isLayoutPlaceholder(value: unknown): value is LayoutPlaceholder {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.elementId === 'string' &&
    ['title', 'body', 'media', 'background', 'custom'].includes(String(value.role)) &&
    hasOnlyOptionalType(value, 'label', 'string') &&
    hasOnlyOptionalType(value, 'required', 'boolean')
  )
}

function isNativeSlideLayout(value: unknown): value is NativeSlideLayout {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.revision === 'number' &&
    Number.isFinite(value.revision) &&
    Array.isArray(value.elements) &&
    value.elements.every((element) => isNativeElement(element)) &&
    Array.isArray(value.placeholders) &&
    value.placeholders.every((placeholder) => isLayoutPlaceholder(placeholder)) &&
    hasOnlyOptionalType(value, 'isBuiltIn', 'boolean') &&
    hasOnlyOptionalType(value, 'referenceWidth', 'number') &&
    hasOnlyOptionalType(value, 'referenceHeight', 'number') &&
    (value.background === undefined || isBackground(value.background))
  )
}

export function validateNativeDeckDocument(
  value: unknown
): { ok: true; value: NativeDeckDocument } | { ok: false; message: string } {
  if (!isRecord(value)) return { ok: false, message: 'Native deck document must be an object.' }
  if (
    value.schemaVersion !== 2 ||
    typeof value.referenceWidth !== 'number' ||
    !Number.isFinite(value.referenceWidth) ||
    value.referenceWidth <= 0 ||
    typeof value.referenceHeight !== 'number' ||
    !Number.isFinite(value.referenceHeight) ||
    value.referenceHeight <= 0 ||
    !Array.isArray(value.slides) ||
    !value.slides.every((slide) => isNativeSlide(slide))
  ) {
    return { ok: false, message: 'Native deck document has invalid fields.' }
  }
  if (
    value.resources !== undefined &&
    (!Array.isArray(value.resources) ||
      !value.resources.every(
        (resource) =>
          isRecord(resource) && typeof resource.name === 'string' && isAssetRef(resource.asset)
      ))
  ) {
    return { ok: false, message: 'Native deck document has invalid resources.' }
  }
  if (
    value.namedStyles !== undefined &&
    (!Array.isArray(value.namedStyles) || !value.namedStyles.every((style) => isNamedStyle(style)))
  ) {
    return { ok: false, message: 'Native deck document has invalid namedStyles.' }
  }
  if (
    value.themes !== undefined &&
    (!Array.isArray(value.themes) || !value.themes.every((theme) => isDeckTheme(theme)))
  ) {
    return { ok: false, message: 'Native deck document has invalid themes.' }
  }
  if (
    value.layouts !== undefined &&
    (!Array.isArray(value.layouts) || !value.layouts.every((layout) => isNativeSlideLayout(layout)))
  ) {
    return { ok: false, message: 'Native deck document has invalid layouts.' }
  }
  return {
    ok: true,
    value: {
      schemaVersion: 2,
      referenceWidth: value.referenceWidth,
      referenceHeight: value.referenceHeight,
      slides: value.slides as NativeDeckDocument['slides'],
      ...(value.resources !== undefined
        ? { resources: value.resources as NativeDeckDocument['resources'] }
        : {}),
      ...(value.namedStyles !== undefined
        ? { namedStyles: value.namedStyles as NativeDeckDocument['namedStyles'] }
        : {}),
      ...(value.themes !== undefined
        ? { themes: value.themes as NativeDeckDocument['themes'] }
        : {}),
      ...(value.layouts !== undefined
        ? { layouts: value.layouts as NativeDeckDocument['layouts'] }
        : {})
    }
  }
}
