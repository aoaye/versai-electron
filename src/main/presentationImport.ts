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

// Helper to parse PPTX text paragraphs with bold, italic, and hyperlink formatting
function parsePptxParagraph(pXml: string, rIdToTarget: Record<string, string>): string {
  let pText = ''
  const tokenRegex = /(<a:r>[\s\S]*?<\/a:r>|<a:br\s*\/?>)/g
  let tokenMatch

  while ((tokenMatch = tokenRegex.exec(pXml)) !== null) {
    const token = tokenMatch[1]
    if (token.startsWith('<a:br')) {
      pText += '\n'
      continue
    }

    const rPrRegex = /<a:rPr([\s\S]*?)>([\s\S]*?)<\/a:rPr>|<a:rPr([\s\S]*?)\/>/i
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

    const tRegex = /<a:t>([\s\S]*?)<\/a:t>/i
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
    const tRegex = /<a:t>([\s\S]*?)<\/a:t>/g
    let tMatch
    while ((tMatch = tRegex.exec(pXml)) !== null) {
      pText += decodeXmlEntities(tMatch[1])
    }
  }

  return pText
}

// Helper to parse coordinate dimensions from PPTX XML
function parseXfrm(
  xfrmXml: string,
  slideWidth: number,
  slideHeight: number
): { x: number; y: number; w: number; h: number } | null {
  const offMatch = /<a:off\s+x="(-?\d+)"\s+y="(-?\d+)"/i.exec(xfrmXml)
  const extMatch = /<a:ext\s+cx="(-?\d+)"\s+cy="(-?\d+)"/i.exec(xfrmXml)
  if (!offMatch || !extMatch) return null

  const offX = parseInt(offMatch[1], 10)
  const offY = parseInt(offMatch[2], 10)
  const extCx = parseInt(extMatch[1], 10)
  const extCy = parseInt(extMatch[2], 10)

  return {
    x: (offX / slideWidth) * 100,
    y: (offY / slideHeight) * 100,
    w: (extCx / slideWidth) * 100,
    h: (extCy / slideHeight) * 100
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

  const pRegex = /<a:p>([\s\S]*?)<\/a:p>/g
  let pMatch
  let firstColor: string | undefined = undefined
  let firstFontSize: number | undefined = undefined
  let firstFontFamily: string | undefined = undefined
  let firstAlign: 'left' | 'center' | 'right' | 'justify' | undefined = undefined

  while ((pMatch = pRegex.exec(txBodyXml)) !== null) {
    const pXml = pMatch[1]

    if (!firstAlign) {
      const pPrMatch = /<a:pPr\s+([\s\S]*?)(?:\/>|>)/i.exec(pXml)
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

// PowerPoint Import Pipeline
export async function importPowerPoint(): Promise<IpcResponse<SlideInfo>> {
  try {
    const result = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [{ name: 'PowerPoint Presentations', extensions: ['pptx', 'ppsx'] }]
    })

    if (result.canceled || result.filePaths.length === 0) {
      return { success: false, error: { message: 'Selection canceled' } }
    }

    const pptxPath = result.filePaths[0]
    const deckId = `deck-pptx-${Date.now()}`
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
      const slideEntries = entries.filter((e) =>
        /^ppt\/slides\/slide[0-9]+\.xml$/.test(e.entryName)
      )
      slideEntries.sort((a, b) => {
        const numA = parseInt(a.entryName.match(/\d+/)![0], 10)
        const numB = parseInt(b.entryName.match(/\d+/)![0], 10)
        return numA - numB
      })
      slideFiles = slideEntries.map((e) => e.entryName)
    }

    if (slideFiles.length === 0) {
      return { success: false, error: { message: 'No slides found in presentation' } }
    }

    const outputDir = path.join(app.getPath('userData'), 'media', 'imported_pptx')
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
            const notePRegex = /<a:p>([\s\S]*?)<\/a:p>/g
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

      // Extract slide elements absolutely positioned
      const elements: SlideElement[] = []
      const elementRegex = /(<p:sp>[\s\S]*?<\/p:sp>|<p:pic>[\s\S]*?<\/p:pic>)/g
      let elMatch

      while ((elMatch = elementRegex.exec(slideXml)) !== null) {
        const elXml = elMatch[1]
        const isSp = elXml.startsWith('<p:sp>')

        const xfrmRegex = /<a:xfrm>([\s\S]*?)<\/a:xfrm>/i
        const xfrmMatch = xfrmRegex.exec(elXml)
        if (!xfrmMatch) continue

        const coords = parseXfrm(xfrmMatch[1], slideWidth, slideHeight)
        if (!coords) continue

        if (isSp) {
          const txBodyRegex = /<p:txBody>([\s\S]*?)<\/p:txBody>/i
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

      // Backward compatible fallbacks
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

    const payload = JSON.stringify({
      type: 'powerpoint',
      importType: 'pptx',
      loop: true,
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

// ODP Import Pipeline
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
    const title = path.basename(odpPath, path.extname(odpPath))

    const zip = new AdmZip(odpPath)
    const contentXml = zip.readAsText('content.xml')
    if (!contentXml) {
      return { success: false, error: { message: 'Failed to read content.xml inside ODP file' } }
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

    // Helper to extract styled text spans and hyperlinks from ODP paragraph XML
    const parseOdpParagraph = (pXml: string): string => {
      let tempXml = pXml.replace(/<text:line-break\s*\/?>/g, '\n')

      // Replace bold/italic text spans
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

      // Replace hyperlinks
      tempXml = tempXml.replace(
        /<text:a[^>]+xlink:href="([^"]+)"[^>]*>([\s\S]*?)<\/text:a>/g,
        '[$2]($1)'
      )

      // Strip remaining XML tags
      const text = tempXml.replace(/<[^>]+>/g, '')
      return decodeXmlEntities(text).trim()
    }

    const outputDir = path.join(app.getPath('userData'), 'media', 'imported_odp')
    const parsedSlides: ProjectSlide[] = []

    // 2. Extract slides (represented as <draw:page>)
    const pageRegex = /<draw:page([\s\S]*?)<\/draw:page>/g
    let pageMatch
    let slideIdx = 0

    while ((pageMatch = pageRegex.exec(contentXml)) !== null) {
      slideIdx++
      const pageContent = pageMatch[1]

      // Extract presenter notes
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

      // Extract slide elements absolutely positioned
      const elements: SlideElement[] = []
      const frameRegex = /<draw:frame([\s\S]*?)<\/draw:frame>/g
      let frameMatch

      while ((frameMatch = frameRegex.exec(pageContent)) !== null) {
        // Skip elements inside notesSlide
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

      // Backward compatible fallbacks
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
      return { success: false, error: { message: 'No slides found in ODP presentation' } }
    }

    const payload = JSON.stringify({
      type: 'powerpoint',
      importType: 'odp',
      loop: true,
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
