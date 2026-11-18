import { app } from 'electron'
import path from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { createSlide } from '../../db/repositories/slideRepository'
import { ProjectSlide, SlideInfo } from '../../shared/types'
import { parseUnpackedPptxFolder, ParsedSlideText } from './pptxParser'
import { convertPresentationToPdf } from './libreOfficeConvert'
import { parsePowerPointFromPath } from '../presentationImport'

export type PptxVisualSource = 'powerpoint' | 'libreoffice' | 'pptx-glimpse' | 'text-only'

export interface PptxExportScriptResult {
  success: boolean
  slideCount: number
  images: string[]
  unpackedDir: string
  error?: string
  format?: string
}

export interface ParsedPptxVisualDeck {
  title: string
  slides: ProjectSlide[]
  sourcePath: string
  importType: 'pptx'
  /** Which raster stage produced slide images (or text-only). */
  visualSource: PptxVisualSource
  /** @deprecated Use visualSource === 'powerpoint' */
  usedComExport: boolean
  /**
   * When set, COM failed and LibreOffice produced a PDF.
   * Renderer should rasterize with pdf.js, then materialize slides.
   */
  pendingPdfPath?: string
  stageNotes: string[]
}

/**
 * Resolves the path to the PowerShell COM export script.
 */
export function getExportScriptPath(): string {
  const possiblePaths = [
    ...(typeof process.resourcesPath === 'string'
      ? [path.join(process.resourcesPath, 'scripts', 'export_pptx.ps1')]
      : []),
    path.join(__dirname, 'scripts', 'export_pptx.ps1'),
    path.join(__dirname, '..', 'scripts', 'export_pptx.ps1'),
    path.join(process.cwd(), 'src', 'main', 'scripts', 'export_pptx.ps1')
  ]

  for (const p of possiblePaths) {
    if (existsSync(p)) {
      return p
    }
  }

  return possiblePaths[possiblePaths.length - 1]
}

/**
 * Runs the PowerShell COM interop export script on Windows.
 */
export async function runPowerShellPptxExport(
  pptxPath: string,
  outputDir: string
): Promise<PptxExportScriptResult> {
  const scriptPath = getExportScriptPath()

  try {
    const execFileAsync = promisify(execFile)
    const { stdout } = await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        scriptPath,
        '-PptxPath',
        pptxPath,
        '-OutputDir',
        outputDir
      ],
      { timeout: 180000 }
    )

    const jsonStart = stdout.indexOf('{')
    const jsonEnd = stdout.lastIndexOf('}')
    if (jsonStart !== -1 && jsonEnd > jsonStart) {
      const jsonStr = stdout.substring(jsonStart, jsonEnd + 1)
      const parsed = JSON.parse(jsonStr) as PptxExportScriptResult
      return parsed
    }
  } catch (err: unknown) {
    console.warn('PowerShell export script execution failed or timed out:', err)
  }

  const unpackedDir = path.join(outputDir, 'unpacked')
  return {
    success: false,
    slideCount: 0,
    images: [],
    unpackedDir,
    error: 'PowerShell execution unavailable or failed'
  }
}

async function collectRasterImages(dir: string): Promise<string[]> {
  const collect = async (current: string): Promise<string[]> => {
    const entries = await fs.readdir(current, { withFileTypes: true })
    const found: string[] = []
    for (const entry of entries) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) {
        if (entry.name.toLowerCase() === 'unpacked') continue
        found.push(...(await collect(full)))
      } else if (/\.(png|jpe?g)$/i.test(entry.name)) {
        found.push(full)
      }
    }
    return found
  }

  try {
    const images = await collect(dir)
    images.sort((a, b) => {
      const numA = parseInt(path.basename(a).replace(/\D/g, ''), 10) || 0
      const numB = parseInt(path.basename(b).replace(/\D/g, ''), 10) || 0
      return numA - numB
    })
    return images
  } catch {
    return []
  }
}

async function ensureUnpackedText(
  filePath: string,
  unpackedDir: string
): Promise<ParsedSlideText[]> {
  try {
    if (!existsSync(unpackedDir)) {
      const AdmZip = (await import('adm-zip')).default
      const zip = new AdmZip(filePath)
      zip.extractAllTo(unpackedDir, true)
    }
    return await parseUnpackedPptxFolder(unpackedDir)
  } catch (e) {
    console.warn('Failed to parse unpacked PPTX text:', e)
    return []
  }
}

function buildSlidesFromImagesAndText(
  deckId: string,
  imagePaths: string[],
  parsedTexts: ParsedSlideText[]
): ProjectSlide[] {
  const maxSlides = Math.max(imagePaths.length, parsedTexts.length, imagePaths.length > 0 ? 0 : 1)
  const slides: ProjectSlide[] = []

  for (let i = 0; i < maxSlides; i++) {
    const textData = parsedTexts[i]
    const imagePath = imagePaths[i]
    const slideTitle = textData?.title || `Slide ${i + 1}`
    const fullText = textData?.text || slideTitle

    slides.push({
      id: `${deckId}-slide-${i + 1}`,
      text: fullText,
      layout: imagePath ? 'image-only' : 'text-only',
      imagePath: imagePath || undefined,
      backgroundType: imagePath ? 'image' : 'color',
      backgroundImage: imagePath || undefined,
      backgroundColor: '#000000',
      transition: 'fade',
      transitionDuration: 500,
      textColor: '#ffffff',
      roleContent: {
        title: slideTitle,
        body: textData?.body || ''
      },
      ...({
        title: slideTitle,
        body: textData?.body || ''
      } as Partial<ProjectSlide>)
    })
  }

  return slides
}

async function tryPptxGlimpse(
  filePath: string,
  outputDir: string
): Promise<{ images: string[] } | { error: string }> {
  try {
    const { convertPptxToPng, initResvgWasm } = await import('pptx-glimpse')
    await initResvgWasm()
    const pptxBytes = await fs.readFile(filePath)
    const report = await convertPptxToPng(pptxBytes, { width: 1920, logLevel: 'off' })

    const slidesDir = path.join(outputDir, 'glimpse')
    await fs.mkdir(slidesDir, { recursive: true })

    const images: string[] = []
    const slideResults =
      (
        report as unknown as {
          slides?: ReadonlyArray<{ slideNumber?: number; png?: Uint8Array | Buffer }>
        }
      ).slides || []

    for (let i = 0; i < slideResults.length; i++) {
      const slide = slideResults[i]
      const png = slide?.png
      if (!png || png.byteLength === 0) continue
      const n = slide.slideNumber ?? i + 1
      const outPath = path.join(slidesDir, `Slide${n}.png`)
      await fs.writeFile(outPath, Buffer.from(png))
      images.push(outPath)
    }

    images.sort((a, b) => {
      const numA = parseInt(path.basename(a).replace(/\D/g, ''), 10) || 0
      const numB = parseInt(path.basename(b).replace(/\D/g, ''), 10) || 0
      return numA - numB
    })

    if (images.length === 0) {
      return { error: 'pptx-glimpse produced no PNG slides' }
    }
    return { images }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return { error: `pptx-glimpse failed: ${message}` }
  }
}

/**
 * Parse a PowerPoint file into image-backed slides via staged cascade:
 * 1) PowerPoint COM PNG/JPEG
 * 2) LibreOffice → PDF (pending renderer pdf.js raster)
 * 3) pptx-glimpse
 * 4) OOXML text-only
 */
export async function parsePptxVisualSlides(
  filePath: string,
  options?: { deckId?: string; outputDir?: string }
): Promise<ParsedPptxVisualDeck> {
  if (!filePath) {
    throw new Error('File path required')
  }

  const ext = path.extname(filePath).toLowerCase()
  if (ext !== '.pptx' && ext !== '.ppt' && ext !== '.ppsx') {
    throw new Error(`Unsupported file extension: ${ext}. Expected .pptx, .ppsx, or .ppt`)
  }

  if (!existsSync(filePath)) {
    throw new Error(`File not found: ${filePath}`)
  }

  const title = path.basename(filePath, ext)
  const deckId =
    options?.deckId || `slides-pptx-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`
  const baseOutputDir = app
    ? app.getPath('userData')
    : path.join(process.cwd(), 'temp_pptx_imports')
  const outputDir = options?.outputDir || path.join(baseOutputDir, 'pptx_exports', deckId)
  const stageNotes: string[] = []

  await fs.mkdir(outputDir, { recursive: true })

  // --- Stage 1: PowerPoint COM PNG, then JPEG ---
  let exportResult: PptxExportScriptResult = {
    success: false,
    slideCount: 0,
    images: [],
    unpackedDir: path.join(outputDir, 'unpacked'),
    error: 'COM skipped'
  }

  if (process.platform === 'win32') {
    exportResult = await pptxService.runPowerShellPptxExport(filePath, outputDir)
  } else {
    stageNotes.push('PowerPoint COM skipped (not Windows)')
  }

  let imagePaths = await collectRasterImages(outputDir)
  if (imagePaths.length === 0 && exportResult.images?.length) {
    imagePaths = exportResult.images
      .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
      .map((p) => (path.isAbsolute(p) ? p : path.join(outputDir, p)))
      .filter((p) => existsSync(p))
  }

  const unpackedDir = exportResult.unpackedDir || path.join(outputDir, 'unpacked')
  let parsedTexts = await ensureUnpackedText(filePath, unpackedDir)

  if (imagePaths.length > 0) {
    const formatNote = exportResult.format ? ` (${exportResult.format})` : ''
    stageNotes.push(`PowerPoint COM export succeeded${formatNote}`)
    return {
      title,
      slides: buildSlidesFromImagesAndText(deckId, imagePaths, parsedTexts),
      sourcePath: filePath,
      importType: 'pptx',
      visualSource: 'powerpoint',
      usedComExport: true,
      stageNotes
    }
  }

  stageNotes.push(
    `PowerPoint COM produced no images${exportResult.error ? `: ${exportResult.error}` : ''}`
  )

  // --- Stage 2: LibreOffice → PDF (renderer completes with pdf.js) ---
  const loDir = path.join(outputDir, 'libreoffice')
  const loResult = await convertPresentationToPdf(filePath, loDir)
  if ('pdfPath' in loResult) {
    stageNotes.push('LibreOffice converted to PDF; awaiting pdf.js raster')
    if (parsedTexts.length === 0) {
      parsedTexts = await ensureUnpackedText(filePath, unpackedDir)
    }
    const textSlides = buildSlidesFromImagesAndText(deckId, [], parsedTexts)
    return {
      title,
      slides: textSlides,
      sourcePath: filePath,
      importType: 'pptx',
      visualSource: 'libreoffice',
      usedComExport: false,
      pendingPdfPath: loResult.pdfPath,
      stageNotes
    }
  }
  stageNotes.push(loResult.error)

  // --- Stage 3: pptx-glimpse (pure Node/WASM) ---
  const glimpse = await tryPptxGlimpse(filePath, outputDir)
  if ('images' in glimpse) {
    stageNotes.push(`pptx-glimpse rendered ${glimpse.images.length} slides`)
    if (parsedTexts.length === 0) {
      parsedTexts = await ensureUnpackedText(filePath, unpackedDir)
    }
    return {
      title,
      slides: buildSlidesFromImagesAndText(deckId, glimpse.images, parsedTexts),
      sourcePath: filePath,
      importType: 'pptx',
      visualSource: 'pptx-glimpse',
      usedComExport: false,
      stageNotes
    }
  }
  stageNotes.push(glimpse.error)

  // --- Stage 4: OOXML text-only ---
  stageNotes.push('Falling back to OOXML text-only slides')
  try {
    const ooxml = await parsePowerPointFromPath(filePath, {
      persistAssetsDir: outputDir,
      deckId
    })
    return {
      title: ooxml.title || title,
      slides: ooxml.slides,
      sourcePath: filePath,
      importType: 'pptx',
      visualSource: 'text-only',
      usedComExport: false,
      stageNotes
    }
  } catch (e) {
    console.warn('OOXML fallback failed:', e)
  }

  if (parsedTexts.length === 0) {
    parsedTexts = await ensureUnpackedText(filePath, unpackedDir)
  }

  return {
    title,
    slides: buildSlidesFromImagesAndText(deckId, [], parsedTexts),
    sourcePath: filePath,
    importType: 'pptx',
    visualSource: 'text-only',
    usedComExport: false,
    stageNotes
  }
}

export const pptxService = {
  getExportScriptPath,
  runPowerShellPptxExport,
  parsePptxVisualSlides,
  importPptxPresentation
}

/**
 * Pipeline to import a PowerPoint file into a VersAI slide deck (library).
 * When LibreOffice PDF is pending, returns without persisting (caller rasters first).
 */
export async function importPptxPresentation(
  filePath: string
): Promise<ParsedPptxVisualDeck & { deck?: SlideInfo }> {
  const deckId = `slides-pptx-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`
  const parsed = await parsePptxVisualSlides(filePath, { deckId })

  if (parsed.pendingPdfPath) {
    return parsed
  }

  const now = new Date()
  const slideDeck: SlideInfo = {
    id: deckId,
    title: parsed.title,
    category: 'General',
    content: JSON.stringify({
      type: 'powerpoint',
      importType: 'pptx',
      visualSource: parsed.visualSource,
      sourceFile: filePath,
      importedAt: now.toISOString(),
      loop: true,
      slides: parsed.slides
    }),
    createdAt: now,
    updatedAt: now
  }

  await createSlide(slideDeck)
  return { ...parsed, deck: slideDeck }
}
