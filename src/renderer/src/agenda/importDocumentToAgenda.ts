import type { ProjectItem, ProjectSlide } from '../../../shared/types'
import { parseImportedDocumentToSlides, type AgendaAddPlan } from './addToAgendaBuilders'
import { fitGeneratedPlainTextSlidesWithDisplayFit } from '../utils/generatedPlainTextSlidesWithDisplayFit'
import { useSettingsStore } from '../stores/settingsStore'

type ImportToastType = 'success' | 'warning' | 'info' | 'danger'

export interface ImportDocumentToasts {
  toast: (message: string, type?: ImportToastType, duration?: number) => string
  updateToast: (
    id: string,
    updates: Partial<{ message: string; type: ImportToastType; duration: number }>
  ) => void
}

export type ImportDocumentResult =
  | { ok: false; toastId?: string }
  | {
      ok: true
      plan: AgendaAddPlan
      successMessage: string
      successType: 'success' | 'info'
      toastId?: string
    }

function fileBaseName(filePath: string): string {
  return (
    filePath
      .replace(/\\/g, '/')
      .split('/')
      .pop()
      ?.replace(/\.[^.]+$/, '') || 'Document'
  )
}

/**
 * PPTX/PDF/txt agenda import. Returns a plan for `commitAgendaPlan`; does not
 * write stores. Failure toasts are emitted here; success toasts are the caller's.
 */
let importItemCounter = 0
function nextDocSuffix(): string {
  importItemCounter += 1
  return `${Date.now()}-${importItemCounter}`
}

export async function importDocumentToAgenda(
  filePath: string,
  toasts: ImportDocumentToasts,
  isCurrent: () => boolean = () => true
): Promise<ImportDocumentResult> {
  const { toast, updateToast } = toasts
  const ext = filePath.split('.').pop()?.toLowerCase() || ''
  const baseName = fileBaseName(filePath)

  if (['pptx', 'ppsx', 'ppt', 'odp'].includes(ext)) {
    const toastId = toast(`Importing "${baseName}" into Agenda…`, 'info', 0)
    const parsed = await window.api.slides.parseForAgenda(filePath).catch((error: unknown) => {
      updateToast(toastId, {
        type: 'danger',
        duration: 5500,
        message: error instanceof Error ? error.message : 'Could not open presentation.'
      })
      return null
    })
    if (!isCurrent()) return { ok: false, toastId }
    if (!parsed) return { ok: false }
    if (!parsed.success || !parsed.data) {
      updateToast(toastId, {
        message: parsed.error?.message || 'Failed to import presentation',
        type: 'danger'
      })
      return { ok: false }
    }

    let slides = parsed.data.slides as ProjectSlide[]
    let title = parsed.data.title || baseName
    let visualSource = parsed.data.visualSource
    let importType = parsed.data.importType

    if (parsed.data.pendingPdfPath) {
      updateToast(toastId, {
        message: `Rasterizing "${baseName}" via LibreOffice PDF…`,
        type: 'info',
        duration: 0
      })
      try {
        const bufferRes = await window.api.fs.readFileBuffer(parsed.data.pendingPdfPath)
        if (!isCurrent()) return { ok: false, toastId }
        if (!bufferRes.success || !bufferRes.data) {
          updateToast(toastId, {
            message: 'Failed to read LibreOffice PDF',
            type: 'danger'
          })
          return { ok: false }
        }
        const { rasterizePdfBuffer } = await import('../utils/pdfImport')
        const { mergePdfPagesWithTextHints } = await import('@shared/pptxImportLabels')
        if (!isCurrent()) return { ok: false, toastId }
        const pagesData = mergePdfPagesWithTextHints(
          await rasterizePdfBuffer(bufferRes.data),
          parsed.data.slides
        )
        if (!isCurrent()) return { ok: false, toastId }
        const materialize = await window.api.slides.materializePdfForAgenda(title, pagesData, {
          importType: 'pptx',
          visualSource: 'libreoffice'
        })
        if (!isCurrent()) return { ok: false, toastId }
        if (!materialize.success || !materialize.data) {
          updateToast(toastId, {
            message: materialize.error?.message || 'Failed to prepare LibreOffice slides',
            type: 'danger'
          })
          return { ok: false }
        }
        slides = materialize.data.slides as ProjectSlide[]
        title = materialize.data.title || title
        visualSource = 'libreoffice'
        importType = materialize.data.importType
      } catch (e: unknown) {
        if (!isCurrent()) return { ok: false, toastId }
        updateToast(toastId, {
          message: e instanceof Error ? e.message : 'LibreOffice PDF raster failed',
          type: 'danger'
        })
        return { ok: false }
      }
    }

    if (!isCurrent()) return { ok: false, toastId }
    if (!slides.length) {
      updateToast(toastId, {
        type: 'danger',
        duration: 5000,
        message: 'No slides found in this presentation.'
      })
      return { ok: false }
    }
    if (
      visualSource === 'text-only' &&
      !window.confirm(
        `Only text could be read from "${title}". Add ${slides.length} slides to Agenda without their original visuals?`
      )
    ) {
      updateToast(toastId, {
        type: 'info',
        duration: 1800,
        message: 'Import cancelled. Agenda unchanged.'
      })
      return { ok: false }
    }
    const { describePptxVisualSource } = await import('@shared/pptxImportLabels')
    const newItemId = `agenda-${importType}-${nextDocSuffix()}`
    const item: ProjectItem = {
      id: newItemId,
      title,
      type: 'presentation',
      loop: true
    }
    const via = describePptxVisualSource(visualSource)
    const textOnlyNote = visualSource === 'text-only' ? ' — visuals unavailable, text only' : ''
    return {
      ok: true,
      plan: { item, slides, insert: 'append', select: 'if-empty' },
      successMessage: `Added "${item.title}" to Agenda via ${via} (${slides.length} slides)${textOnlyNote}`,
      successType: visualSource === 'text-only' ? 'info' : 'success',
      toastId
    }
  }

  if (ext === 'pdf') {
    const toastId = toast(`Importing PDF "${baseName}" into Agenda…`, 'info', 0)
    try {
      const bufferRes = await window.api.fs.readFileBuffer(filePath)
      if (!isCurrent()) return { ok: false, toastId }
      if (!bufferRes.success || !bufferRes.data) {
        updateToast(toastId, {
          message: 'Failed to read PDF file',
          type: 'danger'
        })
        return { ok: false }
      }
      const { rasterizePdfBuffer } = await import('../utils/pdfImport')
      if (!isCurrent()) return { ok: false, toastId }
      const pagesData = await rasterizePdfBuffer(bufferRes.data)
      if (!isCurrent()) return { ok: false, toastId }
      const materialize = await window.api.slides.materializePdfForAgenda(baseName, pagesData)
      if (!isCurrent()) return { ok: false, toastId }
      if (!materialize.success || !materialize.data) {
        updateToast(toastId, {
          message: materialize.error?.message || 'Failed to prepare PDF for Agenda',
          type: 'danger'
        })
        return { ok: false }
      }
      const newItemId = `agenda-pdf-${nextDocSuffix()}`
      const item: ProjectItem = {
        id: newItemId,
        title: materialize.data.title || baseName,
        type: 'presentation',
        loop: false
      }
      return {
        ok: true,
        plan: {
          item,
          slides: materialize.data.slides as ProjectSlide[],
          insert: 'append',
          select: 'if-empty'
        },
        successMessage: `Added PDF "${item.title}" to Agenda (${materialize.data.slides.length} pages)`,
        successType: 'success',
        toastId
      }
    } catch (e: unknown) {
      if (!isCurrent()) return { ok: false, toastId }
      updateToast(toastId, {
        message: e instanceof Error ? e.message : 'PDF import failed',
        type: 'danger'
      })
      return { ok: false }
    }
  }

  const readRes = await window.api.fs.readFile(filePath)
  if (!isCurrent()) return { ok: false }
  if (!readRes.success || !readRes.data?.trim()) {
    toast(`Failed to read file: ${readRes.error?.message || 'The document is empty.'}`, 'danger')
    return { ok: false }
  }

  const contentStr = readRes.data as string
  const newItemId = `doc-${nextDocSuffix()}`
  const parsedDoc = parseImportedDocumentToSlides(contentStr, ext, newItemId, baseName)
  const settings = useSettingsStore.getState()
  const stampedSlides = parsedDoc.slides.map((slide) => ({
    ...slide,
    roleContent: {
      body: slide.text ?? '',
      title: parsedDoc.title,
      ...(parsedDoc.docType === 'presentation' ? { caption: slide.text ?? '' } : {})
    }
  }))
  // Plain-text imports only — PPTX/PDF/native decks return earlier and never paginate.
  const slides = await fitGeneratedPlainTextSlidesWithDisplayFit(stampedSlides, {
    templates: settings.displayTemplates,
    assignments: settings.displayTemplateAssignments,
    defaultPresentationFont: settings.defaultPresentationFont,
    contentType: parsedDoc.docType
  })
  const item: ProjectItem = {
    id: newItemId,
    title: parsedDoc.title,
    type: parsedDoc.docType
  }
  return {
    ok: true,
    plan: { item, slides, insert: 'append', select: 'if-empty' },
    successMessage: `Added "${parsedDoc.title}" to Agenda`,
    successType: 'success'
  }
}
