import { app } from 'electron'
import path from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { createSlide } from '../../db/repositories/slideRepository'
import { ProjectSlide, SlideInfo } from '../../shared/types'
import { parseUnpackedPptxFolder, ParsedSlideText } from './pptxParser'

export interface PptxExportScriptResult {
  success: boolean
  slideCount: number
  images: string[]
  unpackedDir: string
  error?: string
}

export interface ParsedPptxVisualDeck {
  title: string
  slides: ProjectSlide[]
  sourcePath: string
  importType: 'pptx'
  usedComExport: boolean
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
      { timeout: 120000 }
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

export interface PptxSlideObject {
  id: string
  text: string
  title: string
  body: string
  layout: string
  backgroundType: string
  backgroundColor: string
  backgroundImage: string
  imagePath: string
  transition: string
  transitionDuration: number
  textColor?: string
}

/**
 * Parse a PowerPoint file into image-backed slides via COM PNG export + XML text.
 * Does not persist to the slides library (safe for Agenda temporary adds).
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

  await fs.mkdir(outputDir, { recursive: true })

  const exportResult = await pptxService.runPowerShellPptxExport(filePath, outputDir)

  let pngImagePaths: string[] = []
  try {
    const collectPngs = async (dir: string): Promise<string[]> => {
      const entries = await fs.readdir(dir, { withFileTypes: true })
      const found: string[] = []
      for (const entry of entries) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) {
          // Skip OOXML unpack tree — only want COM-exported slide rasters
          if (entry.name.toLowerCase() === 'unpacked') continue
          found.push(...(await collectPngs(full)))
        } else if (/\.png$/i.test(entry.name)) {
          found.push(full)
        }
      }
      return found
    }

    pngImagePaths = await collectPngs(outputDir)
    pngImagePaths.sort((a, b) => {
      const numA = parseInt(path.basename(a).replace(/\D/g, ''), 10) || 0
      const numB = parseInt(path.basename(b).replace(/\D/g, ''), 10) || 0
      return numA - numB
    })
  } catch (e) {
    console.warn('Could not read export directory PNGs:', e)
  }

  // Prefer script-reported image paths when present (PowerShell may emit null slots)
  if (pngImagePaths.length === 0 && exportResult.images?.length) {
    pngImagePaths = exportResult.images
      .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
      .map((p) => (path.isAbsolute(p) ? p : path.join(outputDir, p)))
      .filter((p) => existsSync(p))
  }

  const unpackedDir = exportResult.unpackedDir || path.join(outputDir, 'unpacked')
  let parsedTexts: ParsedSlideText[] = []
  try {
    parsedTexts = await parseUnpackedPptxFolder(unpackedDir)
  } catch (e) {
    console.warn('Failed to parse unpacked PPTX text:', e)
  }

  const usedComExport = pngImagePaths.length > 0
  if (!usedComExport) {
    console.warn(
      'PowerPoint COM PNG export produced no images; using text-only fallback slides.',
      exportResult.error || ''
    )
  }

  const maxSlides = Math.max(pngImagePaths.length, parsedTexts.length, 1)
  const slides: ProjectSlide[] = []

  for (let i = 0; i < maxSlides; i++) {
    const textData = parsedTexts[i]
    const pngPath = pngImagePaths[i]
    const slideTitle = textData?.title || `Slide ${i + 1}`
    const fullText = textData?.text || slideTitle

    slides.push({
      id: `${deckId}-slide-${i + 1}`,
      text: fullText,
      // Faithful imported visual: full-slide PNG; text kept for convert/search
      layout: pngPath ? 'image-only' : 'text-only',
      imagePath: pngPath || undefined,
      backgroundType: pngPath ? 'image' : 'color',
      backgroundImage: pngPath || undefined,
      backgroundColor: '#000000',
      transition: 'fade',
      transitionDuration: 500,
      textColor: '#ffffff',
      // Metadata retained for convert/search tooling (not part of ProjectSlide contract)
      ...({
        title: slideTitle,
        body: textData?.body || ''
      } as Partial<ProjectSlide>)
    })
  }

  return {
    title,
    slides,
    sourcePath: filePath,
    importType: 'pptx',
    usedComExport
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
 * Combines PowerShell COM PNG slide export and XML text parsing.
 */
export async function importPptxPresentation(filePath: string): Promise<SlideInfo> {
  const deckId = `slides-pptx-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`
  const parsed = await parsePptxVisualSlides(filePath, { deckId })

  const now = new Date()
  const slideDeck: SlideInfo = {
    id: deckId,
    title: parsed.title,
    category: 'General',
    content: JSON.stringify({
      type: 'powerpoint',
      importType: 'pptx',
      sourceFile: filePath,
      importedAt: now.toISOString(),
      loop: true,
      slides: parsed.slides
    }),
    createdAt: now,
    updatedAt: now
  }

  await createSlide(slideDeck)
  return slideDeck
}
