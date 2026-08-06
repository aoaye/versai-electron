import { app } from 'electron'
import path from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { createSlide } from '../../db/repositories/slideRepository'
import { SlideInfo } from '../../shared/types'
import { parseUnpackedPptxFolder, ParsedSlideText } from './pptxParser'

export interface PptxExportScriptResult {
  success: boolean
  slideCount: number
  images: string[]
  unpackedDir: string
  error?: string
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
      { timeout: 60000 }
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
    error: 'PowerShell execution unvailable or failed'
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
}

export const pptxService = {
  getExportScriptPath,
  runPowerShellPptxExport,
  importPptxPresentation
}

/**
 * Pipeline to import a PowerPoint (.pptx) file into a VersAI slide deck.
 * Combines PowerShell COM PNG slide export and JSZip/unzipped XML text parsing.
 */
export async function importPptxPresentation(filePath: string): Promise<SlideInfo> {
  if (!filePath) {
    throw new Error('File path required')
  }

  const ext = path.extname(filePath).toLowerCase()
  if (ext !== '.pptx' && ext !== '.ppt') {
    throw new Error(`Unsupported file extension: ${ext}. Expected .pptx or .ppt`)
  }

  if (!existsSync(filePath)) {
    throw new Error(`File not found: ${filePath}`)
  }

  const deckTitle = path.basename(filePath, ext)
  const deckId = `slides-pptx-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`
  const baseOutputDir = app
    ? app.getPath('userData')
    : path.join(process.cwd(), 'temp_pptx_imports')
  const outputDir = path.join(baseOutputDir, 'pptx_exports', deckId)

  await fs.mkdir(outputDir, { recursive: true })

  // 1. Run PowerShell COM Export & Archive Extractor
  const exportResult = await pptxService.runPowerShellPptxExport(filePath, outputDir)

  // 2. Locate exported slide PNG images
  let pngImagePaths: string[] = []
  try {
    const files = await fs.readdir(outputDir)
    const pngs = files.filter((f) => /\.png$/i.test(f))
    pngs.sort((a, b) => {
      const numA = parseInt(a.replace(/\D/g, ''), 10) || 0
      const numB = parseInt(b.replace(/\D/g, ''), 10) || 0
      return numA - numB
    })
    pngImagePaths = pngs.map((f) => path.join(outputDir, f))
  } catch (e) {
    console.warn('Could not read export directory PNGs:', e)
  }

  // 3. Extract text frames from XML
  const unpackedDir = exportResult.unpackedDir || path.join(outputDir, 'unpacked')
  const parsedTexts: ParsedSlideText[] = await parseUnpackedPptxFolder(unpackedDir)

  // 4. Combine into unified slide structures
  const maxSlides = Math.max(pngImagePaths.length, parsedTexts.length, 1)
  const slideObjects: PptxSlideObject[] = []

  for (let i = 0; i < maxSlides; i++) {
    const textData = parsedTexts[i]
    const pngPath = pngImagePaths[i]

    const slideTitle = textData?.title || `Slide ${i + 1}`
    const slideBody = textData?.body || ''
    const fullText = textData?.text || slideTitle

    let imageUri = ''
    if (pngPath) {
      imageUri = pngPath
    }

    slideObjects.push({
      id: `slide-${i + 1}`,
      text: fullText,
      title: slideTitle,
      body: slideBody,
      layout: imageUri ? 'split-vertical' : 'text-only',
      backgroundType: imageUri ? 'image' : 'color',
      backgroundColor: '#1e1e2e',
      backgroundImage: imageUri,
      imagePath: imageUri,
      transition: 'fade',
      transitionDuration: 500
    })
  }

  const now = new Date()
  const slideDeck: SlideInfo = {
    id: deckId,
    title: deckTitle,
    category: 'General',
    content: JSON.stringify({
      type: 'powerpoint',
      sourceFile: filePath,
      importedAt: now.toISOString(),
      slides: slideObjects
    }),
    createdAt: now,
    updatedAt: now
  }

  await createSlide(slideDeck)
  return slideDeck
}
