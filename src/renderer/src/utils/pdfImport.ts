import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs'
import { toPdfUint8Array } from '../../../shared/pdfBuffer'

// Electron's Chromium may lag browser APIs that modern pdf.js assumes.
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
  import.meta.url
).toString()

export interface PdfPageImport {
  text: string
  dataUrl: string
}

/**
 * Rasterize a PDF file buffer into page images + extracted text for import.
 * Uses the pdf.js legacy build for Electron compatibility.
 */
export async function rasterizePdfBuffer(raw: unknown): Promise<PdfPageImport[]> {
  const pdfData = toPdfUint8Array(raw)
  const pdf = await pdfjsLib.getDocument({ data: pdfData }).promise
  const pagesData: PdfPageImport[] = []

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i)
    const viewport = page.getViewport({ scale: 1.5 })
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (!context) {
      throw new Error('Could not create canvas context for PDF page render')
    }
    canvas.height = viewport.height
    canvas.width = viewport.width

    const renderResult = page.render({
      canvasContext: context,
      viewport,
      canvas
    } as Parameters<typeof page.render>[0])
    await (renderResult.promise ?? renderResult)

    const textContent = await page.getTextContent()
    const pageText = textContent.items.map((item) => (item as { str: string }).str).join(' ')

    pagesData.push({
      text: pageText,
      dataUrl: canvas.toDataURL('image/png')
    })
  }

  return pagesData
}
