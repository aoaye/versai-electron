import { dialog, app } from 'electron'
import fs from 'fs/promises'
import path from 'path'
import AdmZip from 'adm-zip'
import { SlideInfo, IpcResponse, ProjectSlide, SlideElement } from '../shared/types'
import { createSlide } from '../db/repositories/slideRepository'

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
}

const TEXT_RUN_RE = /<a:t\b[^>]*>([\s\S]*?)<\/a:t>/gi

function extractPlainTextRuns(xml: string): string {
  const parts: string[] = []
  TEXT_RUN_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = TEXT_RUN_RE.exec(xml)) !== null) {
    const t = decodeXmlEntities(m[1]).trim()
    if (t) parts.push(t)
  }
  return parts.join(' ')
}

// Helper to parse PPTX text paragraphs with bold, italic, and hyperlink formatting
function parsePptxParagraph(pXml: string, rIdToTarget: Record<string, string>): string {
  let pText = ''
  const tokenRegex = /(<a:r\b[\s\S]*?<\/a:r>|<a:br\b[^>]*\/?>)/g
  let tokenMatch

  while ((tokenMatch = tokenRegex.exec(pXml)) !== null) {
    const token = tokenMatch[1]
    if (/^<a:br\b/i.test(token)) {
      pText += '\n'
      continue
    }

    const rPrRegex = /<a:rPr\b([\s\S]*?)>([\s\S]*?)<\/a:rPr>|<a:rPr\b([\s\S]*?)\/>/i
    const rPrMatch = rPrRegex.exec(token)

    let isBold = false
    let isItalic = false
    let url = ''

    if (rPrMatch) {
      const attributes = rPrMatch[1] || rPrMatch[3] || ''
      const innerContent = rPrMatch[2] || ''

      isBold = /\bb="(?:1|true)"/i.test(attributes)
      isItalic = /\bi="(?:1|true)"/i.test(attributes)

      const hlinkMatch = /<a:hlinkClick[^>]+r:id="([^"]+)"/i.exec(innerContent || attributes)
      if (hlinkMatch) {
        const rId = hlinkMatch[1]
        if (
          rIdToTarget[rId] &&
          (rIdToTarget[rId].startsWith('http') || rIdToTarget[rId].startsWith('mailto'))
        ) {
          url = rIdToTarget[rId]
        }
      }
    }

    const tRegex = /<a:t\b[^>]*>([\s\S]*?)<\/a:t>/i
    const tMatch = tRegex.exec(token)
    if (!tMatch) continue

    let runText = decodeXmlEntities(tMatch[1])
    if (!runText) continue

    if (url) {
      runText = `[${runText}](${url})`
    }
    if (isBold && isItalic) {
      runText = `***${runText}***`
    } else if (isBold) {
      runText = `**${runText}**`
    } else if (isItalic) {
      runText = `*${runText}*`
    }

    pText += runText
  }

  if (!pText.trim()) {
    pText = extractPlainTextRuns(pXml)
  }

  return pText
}

// Helper to parse coordinate dimensions from PPTX XML (attribute-order tolerant)
function parseXfrm(
  xfrmXml: string,
  slideWidth: number,
  slideHeight: number
): { x: number; y: number; w: number; h: number } | null {
  const offTag = /<a:off\b[^>]*>/i.exec(xfrmXml)?.[0] || ''
  const extTag = /<a:ext\b[^>]*>/i.exec(xfrmXml)?.[0] || ''
  const offX = /(?:\bx="(-?\d+)")/i.exec(offTag)
  const offY = /(?:\by="(-?\d+)")/i.exec(offTag)
  const extCx = /(?:\bcx="(-?\d+)")/i.exec(extTag)
  const extCy = /(?:\bcy="(-?\d+)")/i.exec(extTag)
  if (!offX || !offY || !extCx || !extCy) return null

  const x = parseInt(offX[1], 10)
  const y = parseInt(offY[1], 10)
  const cx = parseInt(extCx[1], 10)
  const cy = parseInt(extCy[1], 10)

  return {
    x: (x / slideWidth) * 100,
    y: (y / slideHeight) * 100,
    w: (cx / slideWidth) * 100,
    h: (cy / slideHeight) * 100
  }
}

// Helper to parse PPTX text shape styling properties
function parsePptxTextShape(
  txBodyXml: string,
  rIdToTarget: Record<string, string>
): {
  text: string
  color?: string
  fontSize?: number
  fontFamily?: string
  align?: 'left' | 'center' | 'right' | 'justify'
} {
  const paragraphs: string[] = []

  const pRegex = /<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g
  let pMatch
  let firstColor: string | undefined = undefined
  let firstFontSize: number | undefined = undefined
  let firstFontFamily: string | undefined = undefined
  let firstAlign: 'left' | 'center' | 'right' | 'justify' | undefined = undefined

  while ((pMatch = pRegex.exec(txBodyXml)) !== null) {
    const pXml = pMatch[1]

    if (!firstAlign) {
      const pPrMatch = /<a:pPr\b([\s\S]*?)(?:\/>|>)/i.exec(pXml)
      if (pPrMatch) {
        const algnMatch = /\balgn="([^"]+)"/i.exec(pPrMatch[1] || '')
        if (algnMatch) {
          const a = algnMatch[1]
          if (a === 'ctr') firstAlign = 'center'
          else if (a === 'r') firstAlign = 'right'
          else if (a === 'just') firstAlign = 'justify'
          else if (a === 'l') firstAlign = 'left'
        }
      }
    }

    const pText = parsePptxParagraph(pXml, rIdToTarget)
    paragraphs.push(pText)

    // Try to extract color, font size, and font family
    const rPrRegex = /<a:rPr([\s\S]*?)(?:\/>|>)/g
    let rPrMatch
    while ((rPrMatch = rPrRegex.exec(pXml)) !== null) {
      const attrs = rPrMatch[1]

      if (!firstFontSize) {
        const szMatch = /\bsz="(\d+)"/i.exec(attrs)
        if (szMatch) {
          firstFontSize = parseInt(szMatch[1], 10) / 100
        }
      }

      if (!firstColor) {
        const colorMatch = /<a:srgbClr\s+val="([0-9A-F]{6})"/i.exec(pXml)
        if (colorMatch) {
          firstColor = `#${colorMatch[1]}`
        }
      }

      if (!firstFontFamily) {
        const latinMatch = /<a:latin\s+typeface="([^"]+)"/i.exec(pXml)
        if (latinMatch) {
          firstFontFamily = latinMatch[1]
        }
      }
    }
  }

  return {
    text: paragraphs.join('\n').trim(),
    color: firstColor,
    fontSize: firstFontSize,
    fontFamily: firstFontFamily,
    align: firstAlign
  }
}

export interface ParsedPresentationFile {
  title: string
  slides: ProjectSlide[]
  sourcePath: string
  importType: 'pptx' | 'odp' | 'pdf' | string
  visualSource?: string
}

/**
 * Parse a PowerPoint file into slides without persisting to the slides library.
 * Used by library import and temporary Agenda adds.
 */
export async function parsePowerPointFromPath(
  pptxPath: string,
  options?: { persistAssetsDir?: string; deckId?: string }
): Promise<ParsedPresentationFile> {
  const deckId = options?.deckId || `deck-pptx-${Date.now()}`
  const title = path.basename(pptxPath, path.extname(pptxPath))

  const zip = new AdmZip(pptxPath)
  let slideFiles: string[] = []

  let slideWidth = 12192000 // default 16:9 width
  let slideHeight = 6858000 // default 16:9 height

  // 1. Resolve logical slide order & dimensions
  try {
    const presentationXml = zip.readAsText('ppt/presentation.xml')
    const presentationRels = zip.readAsText('ppt/_rels/presentation.xml.rels')

    if (presentationXml) {
      const sldSzMatch = /<p:sldSz\s+cx="(\d+)"\s+cy="(\d+)"/i.exec(presentationXml)
      if (sldSzMatch) {
        slideWidth = parseInt(sldSzMatch[1], 10)
        slideHeight = parseInt(sldSzMatch[2], 10)
      }

      if (presentationRels) {
        const sldIdRegex = /<p:sldId[^>]+r:id="([^"]+)"/g
        const rIds: string[] = []
        let match
        while ((match = sldIdRegex.exec(presentationXml)) !== null) {
          rIds.push(match[1])
        }

        const relRegex = /<Relationship[^>]+Id="([^"]+)"[^>]+Target="([^"]+)"/g
        const rIdToTarget: Record<string, string> = {}
        while ((match = relRegex.exec(presentationRels)) !== null) {
          rIdToTarget[match[1]] = match[2]
        }

        slideFiles = rIds
          .map((rId) => {
            const target = rIdToTarget[rId]
            if (!target) return ''
            return target.startsWith('ppt/') ? target : `ppt/${target}`
          })
          .filter(Boolean)
      }
    }
  } catch (e) {
    console.warn('Failed to parse presentation layout, falling back to sequential slide list:', e)
  }

  // Fallback: list slide files directly from zip and sort numerically
  if (slideFiles.length === 0) {
    const entries = zip.getEntries()
    const slideEntries = entries.filter((e) => /^ppt\/slides\/slide[0-9]+\.xml$/.test(e.entryName))
    slideEntries.sort((a, b) => {
      const numA = parseInt(a.entryName.match(/\d+/)![0], 10)
      const numB = parseInt(b.entryName.match(/\d+/)![0], 10)
      return numA - numB
    })
    slideFiles = slideEntries.map((e) => e.entryName)
  }

  if (slideFiles.length === 0) {
    throw new Error('No slides found in presentation')
  }

  const outputDir =
    options?.persistAssetsDir || path.join(app.getPath('userData'), 'media', 'imported_pptx')
  const parsedSlides: ProjectSlide[] = []

  // 2. Parse each slide
  for (let idx = 0; idx < slideFiles.length; idx++) {
    const slideFile = slideFiles[idx]
    const slideXml = zip.readAsText(slideFile)
    if (!slideXml) continue

    // Resolve slide relationships for hyperlinks and images
    const rIdToTarget: Record<string, string> = {}
    const relsFile = `ppt/slides/_rels/${path.basename(slideFile)}.rels`
    const relsEntry = zip.getEntry(relsFile)
    if (relsEntry) {
      try {
        const relsXml = relsEntry.getData().toString('utf8')
        const relRegex = /<Relationship[^>]+Id="([^"]+)"[^>]+Target="([^"]+)"/g
        let relMatch
        while ((relMatch = relRegex.exec(relsXml)) !== null) {
          let target = relMatch[2]
          if (target.startsWith('../')) {
            target = 'ppt/' + target.substring(3)
          } else if (
            !target.startsWith('ppt/') &&
            !target.startsWith('http://') &&
            !target.startsWith('https://') &&
            !target.startsWith('mailto:')
          ) {
            target = 'ppt/slides/' + target
          }
          rIdToTarget[relMatch[1]] = target
        }
      } catch (e) {
        console.warn(`Failed to parse relationships for ${slideFile}:`, e)
      }
    }

    // Extract slide notes
    let notesText = ''
    try {
      const noteRel = Object.values(rIdToTarget).find((t) => t.includes('notesSlides/notesSlide'))
      if (noteRel) {
        const notesXml = zip.readAsText(noteRel)
        if (notesXml) {
          const noteParagraphs: string[] = []
          const notePRegex = /<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g
          let notePMatch
          while ((notePMatch = notePRegex.exec(notesXml)) !== null) {
            const noteText = parsePptxParagraph(notePMatch[1], {})
            if (noteText) noteParagraphs.push(noteText)
          }
          notesText = noteParagraphs.join('\n')
        }
      }
    } catch (e) {
      console.warn(`Failed to parse notes for ${slideFile}:`, e)
    }

    // Extract slide elements (attribute-tolerant tags)
    const elements: SlideElement[] = []
    const elementRegex = /(<p:sp\b[\s\S]*?<\/p:sp>|<p:pic\b[\s\S]*?<\/p:pic>)/g
    let elMatch
    let textStackIndex = 0

    while ((elMatch = elementRegex.exec(slideXml)) !== null) {
      const elXml = elMatch[1]
      const isSp = /^<p:sp\b/i.test(elXml)

      const xfrmRegex = /<a:xfrm\b[^>]*>([\s\S]*?)<\/a:xfrm>/i
      const xfrmMatch = xfrmRegex.exec(elXml)
      let coords = xfrmMatch ? parseXfrm(xfrmMatch[1], slideWidth, slideHeight) : null
      // Shapes without xfrm still contribute text (stacked layout)
      if (!coords && isSp) {
        coords = { x: 5, y: 8 + textStackIndex * 18, w: 90, h: 16 }
        textStackIndex++
      }
      if (!coords) continue

      if (isSp) {
        const txBodyRegex = /<p:txBody\b[^>]*>([\s\S]*?)<\/p:txBody>/i
        const txBodyMatch = txBodyRegex.exec(elXml)
        if (txBodyMatch) {
          const textShape = parsePptxTextShape(txBodyMatch[1], rIdToTarget)
          if (textShape.text.trim()) {
            elements.push({
              type: 'text',
              x: coords.x,
              y: coords.y,
              w: coords.w,
              h: coords.h,
              text: textShape.text,
              color: textShape.color,
              fontSize: textShape.fontSize,
              fontFamily: textShape.fontFamily,
              align: textShape.align
            })
          }
        }
      } else {
        const blipMatch = /<a:blip[^>]+r:embed="([^"]+)"/i.exec(elXml)
        if (blipMatch) {
          const rId = blipMatch[1]
          const zipImagePath = rIdToTarget[rId]
          if (zipImagePath) {
            const imageEntry = zip.getEntry(zipImagePath)
            if (imageEntry) {
              try {
                const buffer = imageEntry.getData()
                await fs.mkdir(outputDir, { recursive: true })
                const ext = path.extname(zipImagePath) || '.png'
                const localFileName = `${deckId}_slide${idx + 1}_el${elements.length + 1}${ext}`
                const localFilePath = path.join(outputDir, localFileName)
                await fs.writeFile(localFilePath, buffer)

                elements.push({
                  type: 'image',
                  x: coords.x,
                  y: coords.y,
                  w: coords.w,
                  h: coords.h,
                  imagePath: localFilePath
                })
              } catch (e) {
                console.error(`Failed to extract image ${zipImagePath}:`, e)
              }
            }
          }
        }
      }
    }

    let slideText = elements
      .filter((e) => e.type === 'text')
      .map((e) => e.text)
      .join('\n')

    // Last-resort: scrape all text runs if structured parse found nothing
    if (!slideText.trim()) {
      slideText = extractPlainTextRuns(slideXml)
      if (slideText.trim()) {
        elements.push({
          type: 'text',
          x: 5,
          y: 10,
          w: 90,
          h: 80,
          text: slideText,
          color: '#ffffff',
          align: 'center'
        })
      }
    }

    const firstImageEl = elements.find((e) => e.type === 'image')
    const imagePath = firstImageEl ? firstImageEl.imagePath : undefined

    let layout: 'text-only' | 'image-only' | 'split-vertical' = 'text-only'
    if (elements.some((e) => e.type === 'image') && elements.some((e) => e.type === 'text')) {
      layout = 'split-vertical'
    } else if (elements.some((e) => e.type === 'image')) {
      layout = 'image-only'
    }

    parsedSlides.push({
      id: `${deckId}-slide-${idx + 1}`,
      text: slideText,
      layout,
      imagePath,
      backgroundType: 'none',
      backgroundColor: '#000000',
      transition: 'fade',
      duration: 0,
      notes: notesText || undefined,
      elements: elements.length > 0 ? elements : undefined
    })
  }

  if (parsedSlides.length === 0) {
    throw new Error('No slides could be parsed from presentation')
  }

  return {
    title,
    slides: parsedSlides,
    sourcePath: pptxPath,
    importType: 'pptx'
  }
}

// PowerPoint Import Pipeline (persists to slides library)
export async function importPowerPoint(): Promise<IpcResponse<SlideInfo>> {
  try {
    const result = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [{ name: 'PowerPoint Presentations', extensions: ['pptx', 'ppsx', 'ppt'] }]
    })

    if (result.canceled || result.filePaths.length === 0) {
      return { success: false, error: { message: 'Selection canceled' } }
    }

    const pptxPath = result.filePaths[0]
    const deckId = `deck-pptx-${Date.now()}`
    const parsed = await parsePowerPointFromPath(pptxPath, { deckId })

    const payload = JSON.stringify({
      type: 'powerpoint',
      importType: 'pptx',
      loop: true,
      slides: parsed.slides
    })

    const slideDeck: SlideInfo = {
      id: deckId,
      title: parsed.title,
      content: payload,
      createdAt: new Date(),
      updatedAt: new Date()
    }

    await createSlide(slideDeck)
    return { success: true, data: slideDeck }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    return { success: false, error: { message } }
  }
}

/** Persist PDF page rasters for Agenda-only use (not added to slides library). */
export async function materializePdfPagesForAgenda(
  title: string,
  pages: { text: string; dataUrl: string }[],
  options?: { importType?: string; visualSource?: string }
): Promise<ParsedPresentationFile & { visualSource?: string }> {
  const importType = options?.importType || 'pdf'
  const deckId = `agenda-${importType}-${Date.now()}`
  const outputDir = path.join(app.getPath('userData'), 'media', 'agenda_temp', deckId)
  await fs.mkdir(outputDir, { recursive: true })

  const parsedSlides: ProjectSlide[] = []
  for (let idx = 0; idx < pages.length; idx++) {
    const page = pages[idx]
    const base64Data = page.dataUrl.replace(/^data:image\/png;base64,/, '')
    const buffer = Buffer.from(base64Data, 'base64')
    const localFileName = `page${idx + 1}.png`
    const localFilePath = path.join(outputDir, localFileName)
    await fs.writeFile(localFilePath, buffer)

    parsedSlides.push({
      id: `${deckId}-page-${idx + 1}`,
      text: page.text || '',
      layout: 'image-only',
      imagePath: localFilePath,
      backgroundType: 'image',
      backgroundImage: localFilePath,
      backgroundColor: '#000000',
      transition: 'fade',
      duration: 0
    })
  }

  return {
    title,
    slides: parsedSlides,
    sourcePath: '',
    importType,
    visualSource: options?.visualSource
  }
}

/** Persist LibreOffice/PDF rasters into the permanent slides library as a PPTX-origin deck. */
export async function completePptxFromPdfPages(
  title: string,
  pages: { text: string; dataUrl: string }[],
  visualSource: 'libreoffice' = 'libreoffice'
): Promise<SlideInfo> {
  const deckId = `slides-pptx-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`
  const outputDir = path.join(app.getPath('userData'), 'media', 'imported_pptx', deckId)
  await fs.mkdir(outputDir, { recursive: true })

  const parsedSlides: ProjectSlide[] = []
  for (let idx = 0; idx < pages.length; idx++) {
    const page = pages[idx]
    const base64Data = page.dataUrl.replace(/^data:image\/png;base64,/, '')
    const buffer = Buffer.from(base64Data, 'base64')
    const localFilePath = path.join(outputDir, `Slide${idx + 1}.png`)
    await fs.writeFile(localFilePath, buffer)

    parsedSlides.push({
      id: `${deckId}-slide-${idx + 1}`,
      text: page.text || '',
      layout: 'image-only',
      imagePath: localFilePath,
      backgroundType: 'image',
      backgroundImage: localFilePath,
      backgroundColor: '#000000',
      transition: 'fade',
      transitionDuration: 500,
      textColor: '#ffffff'
    })
  }

  const now = new Date()
  const slideDeck: SlideInfo = {
    id: deckId,
    title,
    category: 'General',
    content: JSON.stringify({
      type: 'powerpoint',
      importType: 'pptx',
      visualSource,
      importedAt: now.toISOString(),
      loop: true,
      slides: parsedSlides
    }),
    createdAt: now,
    updatedAt: now
  }

  await createSlide(slideDeck)
  return slideDeck
}

// Helper to parse dimensions from ODP svg attributes
function parseOdpDimension(dimStr: string, pageSize: number): number {
  const num = parseFloat(dimStr)
  if (isNaN(num)) return 0

  let valInCm = num
  if (dimStr.endsWith('in')) {
    valInCm = num * 2.54
  } else if (dimStr.endsWith('mm')) {
    valInCm = num / 10
  } else if (dimStr.endsWith('pt')) {
    valInCm = num * 0.0352778
  }

  return (valInCm / pageSize) * 100
}

/**
 * Parse an ODP file into slides without persisting to the slides library.
 * Used by library import and temporary Agenda adds.
 */
export async function parseOdpFromPath(
  odpPath: string,
  options?: { persistAssetsDir?: string; deckId?: string }
): Promise<ParsedPresentationFile> {
  const deckId = options?.deckId || `deck-odp-${Date.now()}`
  const title = path.basename(odpPath, path.extname(odpPath))

  const zip = new AdmZip(odpPath)
  const contentXml = zip.readAsText('content.xml')
  if (!contentXml) {
    throw new Error('Failed to read content.xml inside ODP file')
  }

  // 1. Parse text style properties (for bold, italic, color, size, font)
  const styleMap: Record<
    string,
    { bold?: boolean; italic?: boolean; fontSize?: number; color?: string; fontFamily?: string }
  > = {}
  const stylesSectionRegex = /<office:automatic-styles>([\s\S]*?)<\/office:automatic-styles>/i
  const stylesMatch = stylesSectionRegex.exec(contentXml)
  if (stylesMatch) {
    const styleRegex = /<style:style[^>]+style:name="([^"]+)"[\s\S]*?>([\s\S]*?)<\/style:style>/g
    let styleMatch
    while ((styleMatch = styleRegex.exec(stylesMatch[1])) !== null) {
      const styleName = styleMatch[1]
      const props = styleMatch[2]

      const bold = /fo:font-weight="bold"/i.test(props)
      const italic = /fo:font-style="italic"/i.test(props)

      let fontSize: number | undefined = undefined
      const sizeMatch = /fo:font-size="(\d+)(?:pt|px)"/i.exec(props)
      if (sizeMatch) {
        fontSize = parseInt(sizeMatch[1], 10)
      }

      let color: string | undefined = undefined
      const colorMatch = /fo:color="([^"]+)"/i.exec(props)
      if (colorMatch) {
        color = colorMatch[1]
      }

      let fontFamily: string | undefined = undefined
      const fontMatch = /(?:style:font-name|fo:font-family)="([^"]+)"/i.exec(props)
      if (fontMatch) {
        fontFamily = fontMatch[1]
      }

      styleMap[styleName] = { bold, italic, fontSize, color, fontFamily }
    }
  }

  const parseOdpParagraph = (pXml: string): string => {
    let tempXml = pXml.replace(/<text:line-break\s*\/?>/g, '\n')

    tempXml = tempXml.replace(
      /<text:span[^>]+text:style-name="([^"]+)"[^>]*>([\s\S]*?)<\/text:span>/g,
      (_match, styleName, spanText) => {
        const style = styleMap[styleName]
        if (style) {
          if (style.bold && style.italic) return `***${spanText}***`
          if (style.bold) return `**${spanText}**`
          if (style.italic) return `*${spanText}*`
        }
        return spanText
      }
    )

    tempXml = tempXml.replace(
      /<text:a[^>]+xlink:href="([^"]+)"[^>]*>([\s\S]*?)<\/text:a>/g,
      '[$2]($1)'
    )

    const text = tempXml.replace(/<[^>]+>/g, '')
    return decodeXmlEntities(text).trim()
  }

  const outputDir =
    options?.persistAssetsDir || path.join(app.getPath('userData'), 'media', 'imported_odp')
  const parsedSlides: ProjectSlide[] = []

  const pageRegex = /<draw:page([\s\S]*?)<\/draw:page>/g
  let pageMatch
  let slideIdx = 0

  while ((pageMatch = pageRegex.exec(contentXml)) !== null) {
    slideIdx++
    const pageContent = pageMatch[1]

    let notesText = ''
    const notesRegex = /<presentation:notes>([\s\S]*?)<\/presentation:notes>/i
    const notesMatch = notesRegex.exec(pageContent)
    if (notesMatch) {
      const noteParagraphs: string[] = []
      const notePRegex = /<text:p[^>]*>([\s\S]*?)<\/text:p>/g
      let notePMatch
      while ((notePMatch = notePRegex.exec(notesMatch[1])) !== null) {
        const noteText = parseOdpParagraph(notePMatch[1])
        if (noteText) noteParagraphs.push(noteText)
      }
      notesText = noteParagraphs.join('\n')
    }

    const elements: SlideElement[] = []
    const frameRegex = /<draw:frame([\s\S]*?)<\/draw:frame>/g
    let frameMatch

    while ((frameMatch = frameRegex.exec(pageContent)) !== null) {
      if (notesMatch && frameMatch.index > pageContent.indexOf('<presentation:notes>')) {
        continue
      }

      const frameXml = frameMatch[1]

      const xAttr = /svg:x="([^"]+)"/.exec(frameXml)
      const yAttr = /svg:y="([^"]+)"/.exec(frameXml)
      const wAttr = /svg:width="([^"]+)"/.exec(frameXml)
      const hAttr = /svg:height="([^"]+)"/.exec(frameXml)

      const x = xAttr ? parseOdpDimension(xAttr[1], 28) : 0
      const y = yAttr ? parseOdpDimension(yAttr[1], 15.75) : 0
      const w = wAttr ? parseOdpDimension(wAttr[1], 28) : 100
      const h = hAttr ? parseOdpDimension(hAttr[1], 15.75) : 100

      const imageMatch = /<draw:image[^>]+xlink:href="([^"]+)"/i.exec(frameXml)
      if (imageMatch) {
        const zipImagePath = imageMatch[1]
        const cleanPath = zipImagePath.startsWith('./') ? zipImagePath.substring(2) : zipImagePath
        const imageEntry = zip.getEntry(cleanPath)
        if (imageEntry) {
          try {
            const buffer = imageEntry.getData()
            await fs.mkdir(outputDir, { recursive: true })
            const ext = path.extname(cleanPath) || '.png'
            const localFileName = `${deckId}_slide${slideIdx}_el${elements.length + 1}${ext}`
            const localFilePath = path.join(outputDir, localFileName)
            await fs.writeFile(localFilePath, buffer)

            elements.push({
              type: 'image',
              x,
              y,
              w,
              h,
              imagePath: localFilePath
            })
          } catch (e) {
            console.error(`Failed to extract ODP image ${cleanPath}:`, e)
          }
        }
      } else {
        const paragraphs: string[] = []
        const pRegex = /<text:p[^>]*>([\s\S]*?)<\/text:p>/g
        let pMatch
        let firstColor: string | undefined = undefined
        let firstFontSize: number | undefined = undefined
        let firstFontFamily: string | undefined = undefined
        const firstAlign: 'left' | 'center' | 'right' | 'justify' | undefined = undefined

        while ((pMatch = pRegex.exec(frameXml)) !== null) {
          const pXml = pMatch[1]
          const pText = parseOdpParagraph(pXml)
          if (pText) paragraphs.push(pText)

          const styleNameMatch = /text:style-name="([^"]+)"/i.exec(pXml)
          if (styleNameMatch) {
            const style = styleMap[styleNameMatch[1]]
            if (style) {
              if (style.color && !firstColor) firstColor = style.color
              if (style.fontSize && !firstFontSize) firstFontSize = style.fontSize
              if (style.fontFamily && !firstFontFamily) firstFontFamily = style.fontFamily
            }
          }
        }

        if (paragraphs.length > 0) {
          elements.push({
            type: 'text',
            x,
            y,
            w,
            h,
            text: paragraphs.join('\n'),
            color: firstColor,
            fontSize: firstFontSize,
            fontFamily: firstFontFamily,
            align: firstAlign
          })
        }
      }
    }

    const slideText = elements
      .filter((e) => e.type === 'text')
      .map((e) => e.text)
      .join('\n')
    const firstImageEl = elements.find((e) => e.type === 'image')
    const imagePath = firstImageEl ? firstImageEl.imagePath : undefined

    let layout: 'text-only' | 'image-only' | 'split-vertical' = 'text-only'
    if (elements.some((e) => e.type === 'image') && elements.some((e) => e.type === 'text')) {
      layout = 'split-vertical'
    } else if (elements.some((e) => e.type === 'image')) {
      layout = 'image-only'
    }

    parsedSlides.push({
      id: `${deckId}-slide-${slideIdx}`,
      text: slideText,
      layout,
      imagePath,
      backgroundType: 'none',
      backgroundColor: '#000000',
      transition: 'fade',
      duration: 0,
      notes: notesText || undefined,
      elements: elements.length > 0 ? elements : undefined
    })
  }

  if (parsedSlides.length === 0) {
    throw new Error('No slides found in ODP presentation')
  }

  return {
    title,
    slides: parsedSlides,
    sourcePath: odpPath,
    importType: 'odp'
  }
}

// ODP Import Pipeline (persists to slides library)
export async function importOdp(): Promise<IpcResponse<SlideInfo>> {
  try {
    const result = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [{ name: 'OpenDocument Presentations', extensions: ['odp'] }]
    })

    if (result.canceled || result.filePaths.length === 0) {
      return { success: false, error: { message: 'Selection canceled' } }
    }

    const odpPath = result.filePaths[0]
    const deckId = `deck-odp-${Date.now()}`
    const parsed = await parseOdpFromPath(odpPath, { deckId })

    const payload = JSON.stringify({
      type: 'powerpoint',
      importType: 'odp',
      loop: true,
      slides: parsed.slides
    })

    const slideDeck: SlideInfo = {
      id: deckId,
      title: parsed.title,
      content: payload,
      createdAt: new Date(),
      updatedAt: new Date()
    }

    await createSlide(slideDeck)
    return { success: true, data: slideDeck }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    return { success: false, error: { message } }
  }
}

// PDF Import Page Saver (Receives canvas image uploads from renderer)
export async function saveImportedPdf(
  title: string,
  pages: { text: string; dataUrl: string }[]
): Promise<IpcResponse<SlideInfo>> {
  try {
    const deckId = `deck-pdf-${Date.now()}`
    const outputDir = path.join(app.getPath('userData'), 'media', 'imported_pdf')
    await fs.mkdir(outputDir, { recursive: true })

    const parsedSlides: ProjectSlide[] = []

    for (let idx = 0; idx < pages.length; idx++) {
      const page = pages[idx]
      // DataUrl format: "data:image/png;base64,iVBORw0KG..."
      const base64Data = page.dataUrl.replace(/^data:image\/png;base64,/, '')
      const buffer = Buffer.from(base64Data, 'base64')

      const localFileName = `${deckId}_page${idx + 1}.png`
      const localFilePath = path.join(outputDir, localFileName)
      await fs.writeFile(localFilePath, buffer)

      parsedSlides.push({
        id: `${deckId}-page-${idx + 1}`,
        text: page.text || '',
        layout: 'image-only',
        imagePath: localFilePath,
        backgroundType: 'none',
        backgroundColor: '#000000',
        transition: 'fade',
        duration: 0
      })
    }

    const payload = JSON.stringify({
      type: 'powerpoint',
      importType: 'pdf',
      loop: false, // Default PDFs to false for loop presentations
      slides: parsedSlides
    })

    const slideDeck: SlideInfo = {
      id: deckId,
      title,
      content: payload,
      createdAt: new Date(),
      updatedAt: new Date()
    }

    await createSlide(slideDeck)
    return { success: true, data: slideDeck }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    return { success: false, error: { message } }
  }
}
