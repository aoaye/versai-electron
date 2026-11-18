import fs from 'fs/promises'
import { existsSync } from 'fs'
import path from 'path'

export interface ParsedSlideText {
  slideIndex: number
  title: string
  body: string
  text: string
}

const XML_ENTITY_MAP: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'"
}

/** Single-pass XML entity decoder (prevents `&amp;lt;` double-decoding into `<`). */
export function decodeXmlEntities(str: string): string {
  return str.replace(
    /&(amp|lt|gt|quot|apos|#(\d+)|#x([0-9a-fA-F]+));/gi,
    (match, name, dec, hex) => {
      const key = String(name).toLowerCase()
      if (key in XML_ENTITY_MAP) return XML_ENTITY_MAP[key]!
      if (dec) {
        const cp = Number.parseInt(dec, 10)
        return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : match
      }
      if (hex) {
        const cp = Number.parseInt(hex, 16)
        return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : match
      }
      return match
    }
  )
}

const TEXT_RUN_RE = /<a:t\b[^>]*>([\s\S]*?)<\/a:t>/gi

export function extractPlainTextRuns(xml: string): string {
  const parts: string[] = []
  TEXT_RUN_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = TEXT_RUN_RE.exec(xml)) !== null) {
    const t = decodeXmlEntities(m[1]).trim()
    if (t) parts.push(t)
  }
  return parts.join(' ')
}

/** Parse PPTX `<a:p>` paragraph XML with bold, italic, and hyperlink formatting. */
export function parsePptxParagraph(pXml: string, rIdToTarget: Record<string, string> = {}): string {
  let pText = ''
  const tokenRegex = /(<a:r\b[\s\S]*?<\/a:r>|<a:br\b[^>]*\/?>)/g
  let tokenMatch: RegExpExecArray | null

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

export function parseXfrm(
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

export function parsePptxTextShape(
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
  let pMatch: RegExpExecArray | null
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

    const rPrRegex = /<a:rPr([\s\S]*?)(?:\/>|>)/g
    let rPrMatch: RegExpExecArray | null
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

/**
 * Parses a single PowerPoint slide XML content string and extracts text frames.
 */
export function parseSlideXml(xmlContent: string): { title: string; body: string; text: string } {
  if (!xmlContent) {
    return { title: '', body: '', text: '' }
  }

  const shapeRegex = /<p:sp\b[\s\S]*?<\/p:sp>/gi
  const shapes: string[] = []
  let match: RegExpExecArray | null

  while ((match = shapeRegex.exec(xmlContent)) !== null) {
    shapes.push(match[0])
  }

  let title = ''
  const bodyParagraphs: string[] = []

  for (const shape of shapes) {
    const isTitle =
      /<p:ph\b[^>]*\btype=["'](?:title|ctrTitle)["']/i.test(shape) ||
      /<p:nvSpPr\b[\s\S]*?\btitle\b/i.test(shape)

    const paragraphRegex = /<a:p\b[\s\S]*?<\/a:p>/gi
    const paragraphs: string[] = []
    let pMatch: RegExpExecArray | null

    while ((pMatch = paragraphRegex.exec(shape)) !== null) {
      const cleaned = extractPlainTextRuns(pMatch[0]).trim()
      if (cleaned) {
        paragraphs.push(cleaned)
      }
    }

    if (paragraphs.length > 0) {
      const shapeText = paragraphs.join('\n')
      if (isTitle && !title) {
        title = shapeText
      } else {
        bodyParagraphs.push(shapeText)
      }
    }
  }

  // If no title was explicitly tagged with placeholder type, use first paragraph block as title
  if (!title && bodyParagraphs.length > 0) {
    title = bodyParagraphs.shift() || ''
  }

  const body = bodyParagraphs.join('\n\n')
  const fullText = [title, body].filter(Boolean).join('\n\n')

  return {
    title,
    body,
    text: fullText
  }
}

/**
 * Parses all slide XML files inside an unpacked PPTX directory structure.
 * Looks in <unpackedDir>/ppt/slides/slide*.xml
 */
export async function parseUnpackedPptxFolder(unpackedDir: string): Promise<ParsedSlideText[]> {
  const slidesDir = path.join(unpackedDir, 'ppt', 'slides')
  if (!existsSync(slidesDir)) {
    return []
  }

  try {
    const files = await fs.readdir(slidesDir)
    const slideFiles = files.filter((f) => /^slide\d+\.xml$/i.test(f))

    // Sort numerically: slide1.xml, slide2.xml, slide10.xml
    slideFiles.sort((a, b) => {
      const numA = parseInt(a.replace(/\D/g, ''), 10) || 0
      const numB = parseInt(b.replace(/\D/g, ''), 10) || 0
      return numA - numB
    })

    const results: ParsedSlideText[] = []

    for (let i = 0; i < slideFiles.length; i++) {
      const fileName = slideFiles[i]
      const xmlPath = path.join(slidesDir, fileName)
      try {
        const xmlContent = await fs.readFile(xmlPath, 'utf-8')
        const parsed = parseSlideXml(xmlContent)
        results.push({
          slideIndex: i + 1,
          ...parsed
        })
      } catch (err) {
        console.error(`Failed to read slide XML ${fileName}:`, err)
        results.push({
          slideIndex: i + 1,
          title: `Slide ${i + 1}`,
          body: '',
          text: `Slide ${i + 1}`
        })
      }
    }

    return results
  } catch (err) {
    console.error('Failed to read unpacked slides directory:', err)
    return []
  }
}
