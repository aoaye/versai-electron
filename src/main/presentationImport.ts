import { dialog, app } from 'electron'
import fs from 'fs/promises'
import path from 'path'
import AdmZip from 'adm-zip'
import { SlideInfo, IpcResponse, ProjectSlide } from '../shared/types'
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

      const hlinkMatch = /<a:hlinkClick[^>]+r:id="([^"]+)"/i.exec(innerContent)
      if (hlinkMatch) {
        const rId = hlinkMatch[1]
        if (rIdToTarget[rId] && rIdToTarget[rId].startsWith('http')) {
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

  return pText.trim()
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

    // 1. Resolve logical slide order
    try {
      const presentationXml = zip.readAsText('ppt/presentation.xml')
      const presentationRels = zip.readAsText('ppt/_rels/presentation.xml.rels')

      if (presentationXml && presentationRels) {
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

      // Extract slide texts
      const paragraphs: string[] = []
      const pRegex = /<a:p>([\s\S]*?)<\/a:p>/g
      let pMatch
      while ((pMatch = pRegex.exec(slideXml)) !== null) {
        const pText = parsePptxParagraph(pMatch[1], rIdToTarget)
        if (pText) {
          paragraphs.push(pText)
        }
      }
      const slideText = paragraphs.join('\n')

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

      // Extract image assets
      const imagesInSlide: string[] = []
      const embedRegex = /(?:embed|id)="([^"]+)"/g
      let embedMatch
      while ((embedMatch = embedRegex.exec(slideXml)) !== null) {
        const rId = embedMatch[1]
        if (rIdToTarget[rId] && rIdToTarget[rId].includes('media/')) {
          imagesInSlide.push(rIdToTarget[rId])
        }
      }

      let layout: 'text-only' | 'image-only' | 'split-vertical' = 'text-only'
      let imagePath: string | undefined = undefined

      if (imagesInSlide.length > 0) {
        const zipImagePath = imagesInSlide[0]
        const imageEntry = zip.getEntry(zipImagePath)
        if (imageEntry) {
          try {
            const buffer = imageEntry.getData()
            await fs.mkdir(outputDir, { recursive: true })
            const ext = path.extname(zipImagePath) || '.png'
            const localFileName = `${deckId}_slide${idx + 1}_image1${ext}`
            const localFilePath = path.join(outputDir, localFileName)
            await fs.writeFile(localFilePath, buffer)

            imagePath = localFilePath
            layout = slideText ? 'split-vertical' : 'image-only'
          } catch (e) {
            console.error(`Failed to extract image ${zipImagePath} for slide ${idx + 1}:`, e)
          }
        }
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
        notes: notesText || undefined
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

    // 1. Parse text style properties (for bold and italic)
    const styleMap: Record<string, { bold?: boolean; italic?: boolean }> = {}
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
        styleMap[styleName] = { bold, italic }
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

      // Extract slide texts
      const paragraphs: string[] = []
      const pRegex = /<text:p[^>]*>([\s\S]*?)<\/text:p>/g
      let pMatch
      while ((pMatch = pRegex.exec(pageContent)) !== null) {
        // Skip presenter notes nested text inside page content
        if (pMatch.index > pageContent.indexOf('<presentation:notes>')) {
          continue
        }
        const pText = parseOdpParagraph(pMatch[1])
        if (pText) paragraphs.push(pText)
      }
      const slideText = paragraphs.join('\n')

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

      // Extract image reference
      let layout: 'text-only' | 'image-only' | 'split-vertical' = 'text-only'
      let imagePath: string | undefined = undefined

      const imgRegex = /<draw:image[^>]+xlink:href="([^"]+)"/i
      const imgMatch = imgRegex.exec(pageContent)
      if (imgMatch) {
        const zipImagePath = imgMatch[1] // e.g. "Pictures/1000000000000320000002580556CDA6.png"
        const imageEntry = zip.getEntry(zipImagePath)
        if (imageEntry) {
          try {
            const buffer = imageEntry.getData()
            await fs.mkdir(outputDir, { recursive: true })
            const ext = path.extname(zipImagePath) || '.png'
            const localFileName = `${deckId}_slide${slideIdx}_image1${ext}`
            const localFilePath = path.join(outputDir, localFileName)
            await fs.writeFile(localFilePath, buffer)

            imagePath = localFilePath
            layout = slideText ? 'split-vertical' : 'image-only'
          } catch (e) {
            console.error(`Failed to extract image ${zipImagePath} for slide ${slideIdx}:`, e)
          }
        }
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
        notes: notesText || undefined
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
