/** Labels for PPTX visual import stages (toast copy). */
export function describePptxVisualSource(
  source: 'powerpoint' | 'libreoffice' | 'pptx-glimpse' | 'text-only' | string | undefined
): string {
  switch (source) {
    case 'powerpoint':
      return 'PowerPoint'
    case 'libreoffice':
      return 'LibreOffice'
    case 'pptx-glimpse':
      return 'pptx-glimpse'
    case 'text-only':
      return 'text only'
    default:
      return source || 'unknown'
  }
}

/**
 * Merge pdf.js page rasters with optional text hints from an earlier PPTX parse.
 */
export function mergePdfPagesWithTextHints(
  pages: { text: string; dataUrl: string }[],
  textSlides?: Array<{ text?: string } | null | undefined>
): { text: string; dataUrl: string }[] {
  return pages.map((page, i) => ({
    dataUrl: page.dataUrl,
    text: (textSlides?.[i]?.text || '').trim() || page.text || ''
  }))
}
