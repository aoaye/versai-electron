import { dialog, app } from 'electron'
import fs from 'fs/promises'
import path from 'path'
import AdmZip from 'adm-zip'
import { SlideInfo, IpcResponse, ProjectSlide, SlideElement } from '../shared/types'
import { createSlide } from '../db/repositories/slideRepository'
import {
  decodeXmlEntities,
  extractPlainTextRuns,
  parsePptxParagraph,
  parsePptxTextShape,
  parseXfrm
} from './services/pptxParser'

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
function parseOdpLengthCm(dimStr: string): number {
  const num = parseFloat(dimStr)
  if (isNaN(num)) return 0
  if (dimStr.endsWith('in')) return num * 2.54
  if (dimStr.endsWith('mm')) return num / 10
  if (dimStr.endsWith('pt')) return num * 0.0352778
  if (dimStr.endsWith('px')) return (num * 2.54) / 96
  return num
}

function parseOdpDimension(dimStr: string, pageSize: number): number {
  const valInCm = parseOdpLengthCm(dimStr)
  return pageSize > 0 ? (valInCm / pageSize) * 100 : 0
}

function isDarkHexColor(color: string | undefined): boolean {
  if (!color) return false
  const trimmed = color.trim()
  let r: number
  let g: number
  let b: number
  const m6 = /^#([0-9a-f]{6})$/i.exec(trimmed)
  const m3 = /^#([0-9a-f]{3})$/i.exec(trimmed)
  if (m6) {
    r = parseInt(m6[1].slice(0, 2), 16)
    g = parseInt(m6[1].slice(2, 4), 16)
    b = parseInt(m6[1].slice(4, 6), 16)
  } else if (m3) {
    r = parseInt(m3[1][0] + m3[1][0], 16)
    g = parseInt(m3[1][1] + m3[1][1], 16)
    b = parseInt(m3[1][2] + m3[1][2], 16)
  } else {
    return false
  }
  return 0.299 * r + 0.587 * g + 0.114 * b < 72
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
  const stylesXml = zip.getEntry('styles.xml') ? zip.readAsText('styles.xml') : ''

  // Extract real slide page dimensions from styles.xml via master-page -> page-layout
  // (avoiding portrait Notes/Handout page layouts that often appear first in styles.xml).
  let pageWidthCm = 28
  let pageHeightCm = 15.75
  if (stylesXml) {
    const pageLayouts: Record<string, { w: number; h: number }> = {}
    const plRegex = /<style:page-layout\b([^>]*)>([\s\S]*?)<\/style:page-layout>/gi
    let plMatch
    while ((plMatch = plRegex.exec(stylesXml)) !== null) {
      const name = /style:name="([^"]+)"/i.exec(plMatch[1])?.[1]
      const props = /<style:page-layout-properties\b([^>]*?)\/?>/i.exec(plMatch[2])?.[1]
      if (!name || !props) continue
      const pw = /fo:page-width="([^"]+)"/i.exec(props)?.[1]
      const ph = /fo:page-height="([^"]+)"/i.exec(props)?.[1]
      if (pw && ph) {
        const w = parseOdpLengthCm(pw)
        const h = parseOdpLengthCm(ph)
        if (w > 0 && h > 0) pageLayouts[name] = { w, h }
      }
    }
    const masterPageLayoutName = /<style:master-page\b[^>]*style:page-layout-name="([^"]+)"/i.exec(
      stylesXml
    )?.[1]
    const chosenLayout =
      (masterPageLayoutName ? pageLayouts[masterPageLayoutName] : undefined) ??
      Object.values(pageLayouts).find((l) => l.w > l.h) ??
      Object.values(pageLayouts)[0]
    if (chosenLayout) {
      pageWidthCm = chosenLayout.w
      pageHeightCm = chosenLayout.h
    }
  }

  // Extract named fill images from styles.xml (used for slide/master bitmap backgrounds).
  const fillImages: Record<string, string> = {}
  const fillImgRegex = /<draw:fill-image\b([^>]*?)\/?>/gi
  let fillImgMatch
  while ((fillImgMatch = fillImgRegex.exec(stylesXml)) !== null) {
    const attrs = fillImgMatch[1]
    const nameMatch = /draw:name="([^"]+)"/i.exec(attrs)
    const hrefMatch = /xlink:href="([^"]+)"/i.exec(attrs)
    if (nameMatch && hrefMatch) {
      fillImages[nameMatch[1]] = hrefMatch[1]
    }
  }

  // 1. Parse text & drawing-page style properties from both styles.xml and content.xml
  const styleMap: Record<
    string,
    {
      bold?: boolean
      italic?: boolean
      fontSize?: number
      color?: string
      fontFamily?: string
      align?: 'left' | 'center' | 'right' | 'justify'
    }
  > = {}
  const pageFillMap: Record<string, { fill?: string; fillColor?: string; fillImageName?: string }> =
    {}

  const parseStylesFromXml = (xml: string): void => {
    const styleRegex = /<style:style\b([^>]*)>([\s\S]*?)<\/style:style>/g
    let styleMatch
    while ((styleMatch = styleRegex.exec(xml)) !== null) {
      const openAttrs = styleMatch[1]
      const nameMatch = /style:name="([^"]+)"/i.exec(openAttrs)
      if (!nameMatch) continue
      const styleName = nameMatch[1]
      const props = styleMatch[2]

      const bold = /fo:font-weight="bold"/i.test(props)
      const italic = /fo:font-style="italic"/i.test(props)

      let fontSize: number | undefined = undefined
      const sizeMatch = /fo:font-size="(\d+(?:\.\d+)?)(?:pt|px)"/i.exec(props)
      if (sizeMatch) {
        fontSize = Math.round(parseFloat(sizeMatch[1]))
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

      let align: 'left' | 'center' | 'right' | 'justify' | undefined = undefined
      const alignMatch = /fo:text-align="(left|center|right|justify|start|end)"/i.exec(props)
      if (alignMatch) {
        const raw = alignMatch[1].toLowerCase()
        align =
          raw === 'start'
            ? 'left'
            : raw === 'end'
              ? 'right'
              : (raw as 'left' | 'center' | 'right' | 'justify')
      }

      if (bold || italic || fontSize !== undefined || color || fontFamily || align) {
        styleMap[styleName] = { bold, italic, fontSize, color, fontFamily, align }
      }

      const dpMatch = /<style:drawing-page-properties\b([^>]*?)\/?>/i.exec(props)
      if (dpMatch) {
        const dpAttrs = dpMatch[1]
        const fill = /draw:fill="([^"]+)"/i.exec(dpAttrs)?.[1]
        const fillColor = /draw:fill-color="([^"]+)"/i.exec(dpAttrs)?.[1]
        const fillImageName = /draw:fill-image-name="([^"]+)"/i.exec(dpAttrs)?.[1]
        if (fill || fillColor || fillImageName) {
          pageFillMap[styleName] = { fill, fillColor, fillImageName }
        }
      }
    }
  }

  if (stylesXml) parseStylesFromXml(stylesXml)
  parseStylesFromXml(contentXml)

  // Map master-page names to their drawing-page style names for background inheritance.
  const masterPageStyleMap: Record<string, string> = {}
  if (stylesXml) {
    const mpRegex = /<style:master-page\b([^>]*)>/gi
    let mpMatch
    while ((mpMatch = mpRegex.exec(stylesXml)) !== null) {
      const attrs = mpMatch[1]
      const mpName = /style:name="([^"]+)"/i.exec(attrs)?.[1]
      const dpStyle = /draw:style-name="([^"]+)"/i.exec(attrs)?.[1]
      if (mpName && dpStyle) {
        masterPageStyleMap[mpName] = dpStyle
      }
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

  const pageRegex = /<draw:page\b([^>]*)>([\s\S]*?)<\/draw:page>/g
  let pageMatch
  let slideIdx = 0

  while ((pageMatch = pageRegex.exec(contentXml)) !== null) {
    slideIdx++
    const pageOpenAttrs = pageMatch[1]
    const pageContent = pageMatch[2]

    let notesText = ''
    const notesRegex = /<presentation:notes\b[^>]*>([\s\S]*?)<\/presentation:notes>/i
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
    const notesStart = notesMatch ? notesMatch.index : -1
    const shapeRegex =
      /<draw:(frame|custom-shape|rect|ellipse|polygon)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/draw:\1>)/g
    let frameMatch

    while ((frameMatch = shapeRegex.exec(pageContent)) !== null) {
      if (notesStart !== -1 && frameMatch.index > notesStart) {
        continue
      }
      // Self-closing shapes carry attributes in group 2 and no inner XML body.
      const frameXml = `${frameMatch[2]} ${frameMatch[3] ?? ''}`

      const xAttr = /svg:x="([^"]+)"/.exec(frameXml)
      const yAttr = /svg:y="([^"]+)"/.exec(frameXml)
      const wAttr = /svg:width="([^"]+)"/.exec(frameXml)
      const hAttr = /svg:height="([^"]+)"/.exec(frameXml)

      const x = xAttr ? parseOdpDimension(xAttr[1], pageWidthCm) : 0
      const y = yAttr ? parseOdpDimension(yAttr[1], pageHeightCm) : 0
      const w = wAttr ? parseOdpDimension(wAttr[1], pageWidthCm) : 100
      const h = hAttr ? parseOdpDimension(hAttr[1], pageHeightCm) : 100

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
        const pRegex = /<text:(p|h)\b([^>]*)>([\s\S]*?)<\/text:\1>/g
        let pMatch
        let firstColor: string | undefined = undefined
        let firstFontSize: number | undefined = undefined
        let firstFontFamily: string | undefined = undefined
        let firstAlign: 'left' | 'center' | 'right' | 'justify' | undefined = undefined

        const frameTextStyleName = /draw:text-style-name="([^"]+)"/i.exec(frameXml)?.[1]
        if (frameTextStyleName && styleMap[frameTextStyleName]) {
          const fsStyle = styleMap[frameTextStyleName]
          if (fsStyle.color) firstColor = fsStyle.color
          if (fsStyle.fontSize) firstFontSize = fsStyle.fontSize
          if (fsStyle.fontFamily) firstFontFamily = fsStyle.fontFamily
          if (fsStyle.align) firstAlign = fsStyle.align
        }

        while ((pMatch = pRegex.exec(frameXml)) !== null) {
          const pAttrs = pMatch[2]
          const pXml = pMatch[3]
          const pText = parseOdpParagraph(pXml)
          if (pText) paragraphs.push(pText)

          const styleNameMatch = /text:style-name="([^"]+)"/i.exec(pAttrs)
          if (styleNameMatch) {
            const style = styleMap[styleNameMatch[1]]
            if (style) {
              if (style.color && !firstColor) firstColor = style.color
              if (style.fontSize && !firstFontSize) firstFontSize = style.fontSize
              if (style.fontFamily && !firstFontFamily) firstFontFamily = style.fontFamily
              if (style.align && !firstAlign) firstAlign = style.align
            }
          }
          const spanStyleMatch = /<text:span[^>]+text:style-name="([^"]+)"/i.exec(pXml)
          if (spanStyleMatch) {
            const spanStyle = styleMap[spanStyleMatch[1]]
            if (spanStyle) {
              if (spanStyle.color && !firstColor) firstColor = spanStyle.color
              if (spanStyle.fontSize && !firstFontSize) firstFontSize = spanStyle.fontSize
              if (spanStyle.fontFamily && !firstFontFamily) firstFontFamily = spanStyle.fontFamily
              if (spanStyle.align && !firstAlign) firstAlign = spanStyle.align
            }
          }
        }

        const pageWidthPt = (pageWidthCm / 2.54) * 72
        const ptToRefScale = pageWidthPt > 0 ? 1920 / pageWidthPt : 2
        if (firstFontSize !== undefined) {
          firstFontSize = Math.round(firstFontSize * ptToRefScale)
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

    if (elements.length === 0) {
      console.warn(
        `ODP import: slide ${slideIdx} in "${title}" recovered zero text or image elements.`
      )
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

    // Resolve slide or master-page background (solid color or bitmap image).
    let backgroundType: 'none' | 'color' | 'image' = 'none'
    let backgroundColor = '#000000'
    let backgroundImage: string | undefined = undefined
    const pageStyleName = /draw:style-name="([^"]+)"/i.exec(pageOpenAttrs)?.[1]
    const masterPageName = /draw:master-page-name="([^"]+)"/i.exec(pageOpenAttrs)?.[1]
    const resolvedFill =
      (pageStyleName ? pageFillMap[pageStyleName] : undefined) ??
      (masterPageName && masterPageStyleMap[masterPageName]
        ? pageFillMap[masterPageStyleMap[masterPageName]]
        : undefined)

    if (resolvedFill?.fill === 'solid' && resolvedFill.fillColor) {
      backgroundType = 'color'
      backgroundColor = resolvedFill.fillColor
    } else if (resolvedFill?.fill === 'bitmap' && resolvedFill.fillImageName) {
      const href = fillImages[resolvedFill.fillImageName]
      if (href) {
        const cleanHref = href.startsWith('./') ? href.substring(2) : href
        const bgEntry = zip.getEntry(cleanHref)
        if (bgEntry) {
          try {
            await fs.mkdir(outputDir, { recursive: true })
            const ext = path.extname(cleanHref) || '.png'
            const localFilePath = path.join(outputDir, `${deckId}_slide${slideIdx}_bg${ext}`)
            await fs.writeFile(localFilePath, bgEntry.getData())
            backgroundType = 'image'
            backgroundImage = localFilePath
          } catch (e) {
            console.error(`Failed to extract ODP background image ${cleanHref}:`, e)
          }
        }
      }
    }

    // Contrast guard: avoid invisible dark text on default black background when ODP has no fill.
    if (
      backgroundType === 'none' &&
      elements.some((e) => e.type === 'text' && isDarkHexColor(e.color))
    ) {
      backgroundType = 'color'
      backgroundColor = '#ffffff'
    }

    parsedSlides.push({
      id: `${deckId}-slide-${slideIdx}`,
      text: slideText,
      layout,
      imagePath,
      backgroundType,
      backgroundColor,
      ...(backgroundImage ? { backgroundImage } : {}),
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
