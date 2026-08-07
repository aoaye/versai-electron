import { mergePdfPagesWithTextHints, describePptxVisualSource } from '@shared/pptxImportLabels'

describe('pptxImportLabels', () => {
  it('describes visual sources for toasts', () => {
    expect(describePptxVisualSource('powerpoint')).toBe('PowerPoint')
    expect(describePptxVisualSource('libreoffice')).toBe('LibreOffice')
    expect(describePptxVisualSource('pptx-glimpse')).toBe('pptx-glimpse')
    expect(describePptxVisualSource('text-only')).toBe('text only')
  })

  it('prefers PPTX text hints over PDF-extracted text', () => {
    const merged = mergePdfPagesWithTextHints(
      [
        { text: 'pdf page 1', dataUrl: 'data:1' },
        { text: 'pdf page 2', dataUrl: 'data:2' }
      ],
      [{ text: 'Slide one body' }, { text: '' }]
    )
    expect(merged[0].text).toBe('Slide one body')
    expect(merged[1].text).toBe('pdf page 2')
  })
})
